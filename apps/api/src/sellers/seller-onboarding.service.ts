import { EventEmitter2 } from '@nestjs/event-emitter';
import { PasswordService } from '../auth/password.service';
import { EVENTS } from '../notifications/notification.events';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { DocumentType, Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { AuditService } from '../audit/audit.service';
import { SellerContext } from '../common/auth-user';
import { CryptoService } from '../common/crypto/crypto.service';
import { isValidIban, normalizeIban } from '../common/utils/iban';
import { slugify, uniqueSlug } from '../common/utils/slug';
import { PrismaService } from '../prisma/prisma.service';
import { validateUpload } from '../storage/file-validation';
import { StorageService } from '../storage/storage.service';
import { ApplySellerDto, UpdateBankDto, UpdatePickupDto, UpdateSellerProfileDto } from './dto/seller.dto';

const LEGAL_FIELDS = ['businessName', 'legalName', 'commercialRegNo', 'taxNumber'] as const;
/** What a business needs to sell in Qatar: CR copy, the owner's or signatory's QID, the establishment card, a bank letter. */
export const REQUIRED_DOCS: DocumentType[] = ['COMMERCIAL_REGISTRATION', 'QID', 'ESTABLISHMENT_CARD', 'BANK_LETTER'];
/** Default return window (and payout hold) for a new marketplace seller, in days. */
export const MARKETPLACE_RETURN_DAYS = 7;
const MAX_DOCUMENTS = 20;

@Injectable()
export class SellerOnboardingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly crypto: CryptoService,
    private readonly storage: StorageService,
    private readonly passwords: PasswordService,
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  /** Any logged-in user can apply. They get the SELLER role now; seller routes stay locked until approval. */
  async apply(userId: string, dto: ApplySellerDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { countryCode: true, seller: { select: { id: true } } } });
    if (!user) throw new NotFoundException('User not found');
    if (user.seller) throw new ConflictException('You already have a seller account');

    const sellerRole = await this.prisma.role.findUniqueOrThrow({ where: { code: 'SELLER' } });
    const base = slugify(dto.storeName, 50);
    const taken = await this.prisma.store.findUnique({ where: { slug: base }, select: { id: true } });

    try {
      const seller = await this.prisma.$transaction(async (tx) => {
        const s = await tx.seller.create({
          data: {
            ownerUserId: userId,
            businessName: dto.businessName,
            commercialRegNo: dto.commercialRegNo,
            contactEmail: dto.contactEmail,
            contactPhone: dto.contactPhone,
            countryCode: user.countryCode,
            // FastMoveX policy: 7-day returns for marketplace sellers, so their money is released 7 days after delivery
            // and reaches their bank in the next weekly payout (within 14 days). Staff can change it per seller.
            returnWindowDays: MARKETPLACE_RETURN_DAYS,
            store: {
              create: {
                slug: taken ? uniqueSlug(dto.storeName) : base,
                name: dto.storeName,
                nameAr: dto.storeNameAr,
                description: dto.description,
                isActive: false, // becomes active on approval
              },
            },
          },
          select: { id: true, status: true, store: { select: { slug: true, name: true } } },
        });
        await tx.userRole.upsert({
          where: { userId_roleId: { userId, roleId: sellerRole.id } },
          update: {},
          create: { userId, roleId: sellerRole.id },
        });
        return s;
      });
      // the seller policy version they accepted is kept with the application, as proof of agreement
      await this.audit.log({ actorId: userId, action: 'seller.apply', entityType: 'Seller', entityId: seller.id, ...(dto.acceptedPolicy && { after: { acceptedPolicy: dto.acceptedPolicy } }) });
      // Client must call POST /auth/refresh to receive a token that includes the SELLER role.
      return { ...seller, requiresTokenRefresh: true };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('You already have a seller account');
      }
      throw err;
    }
  }

  async getMine(sellerId: string) {
    const s = await this.prisma.seller.findUniqueOrThrow({
      where: { id: sellerId },
      select: {
        id: true, businessName: true, legalName: true, commercialRegNo: true, taxNumber: true,
        contactEmail: true, contactPhone: true, countryCode: true, status: true, rejectionReason: true,
        approvedAt: true, bankName: true, accountHolder: true, ibanLast4: true, createdAt: true,
        store: { select: { id: true, slug: true, name: true, nameAr: true, description: true, descriptionAr: true, logoKey: true, bannerKey: true, city: true, isActive: true } },
        documents: { select: { id: true, type: true, status: true, note: true, createdAt: true }, orderBy: { createdAt: 'desc' } },
      },
    });
    const { store, ...rest } = s;
    const pickup = await this.pickupOf(sellerId);
    return {
      ...rest,
      pickup,
      store: store && { ...store, logoUrl: this.storage.publicUrl(store.logoKey), bannerUrl: this.storage.publicUrl(store.bannerKey) },
      checklist: this.checklist({ hasBank: !!s.ibanLast4, commercialRegNo: s.commercialRegNo, documents: s.documents, hasPickup: !!pickup }),
    };
  }

  /** The pickup address (main warehouse), or null when the seller has not given one yet. */
  private async pickupOf(sellerId: string) {
    const w = await this.prisma.warehouse.findFirst({ where: { sellerId, isDefault: true }, select: { city: true, address: true } });
    if (!w?.address) return null;
    try {
      const a = JSON.parse(w.address) as { zone?: string; street?: string; building?: string; details?: string };
      return { city: w.city ?? '', zone: a.zone ?? '', street: a.street ?? '', building: a.building ?? '', details: a.details ?? '' };
    } catch {
      return { city: w.city ?? '', zone: '', street: '', building: '', details: w.address };
    }
  }

  /** Save where the courier picks orders up: the main warehouse's address (made if missing). */
  async updatePickup(seller: SellerContext, dto: UpdatePickupDto, actorId: string) {
    const address = JSON.stringify({ zone: dto.zone, street: dto.street, building: dto.building, ...(dto.details && { details: dto.details }) });
    const found = await this.prisma.warehouse.findFirst({ where: { sellerId: seller.id, isDefault: true }, select: { id: true } });
    if (found) await this.prisma.warehouse.update({ where: { id: found.id }, data: { city: dto.city, address } });
    else await this.prisma.warehouse.create({ data: { sellerId: seller.id, code: 'MAIN', name: 'Main warehouse', nameAr: 'المستودع الرئيسي', city: dto.city, address, isDefault: true } });
    await this.audit.log({ actorId, action: 'seller.pickup_update', entityType: 'Seller', entityId: seller.id, after: { city: dto.city, zone: dto.zone } });
    return this.pickupOf(seller.id);
  }

  async updateProfile(seller: SellerContext, dto: UpdateSellerProfileDto, actorId: string) {
    if (seller.status === 'APPROVED' && LEGAL_FIELDS.some((f) => dto[f] !== undefined)) {
      throw new BadRequestException('Legal details of an approved seller can only be changed through support');
    }
    await this.prisma.seller.update({
      where: { id: seller.id },
      data: {
        businessName: dto.businessName, legalName: dto.legalName, commercialRegNo: dto.commercialRegNo, taxNumber: dto.taxNumber,
        contactEmail: dto.contactEmail, contactPhone: dto.contactPhone,
        store: {
          update: { name: dto.storeName, nameAr: dto.storeNameAr, description: dto.description, descriptionAr: dto.descriptionAr, city: dto.city },
        },
      },
    });
    await this.audit.log({ actorId, action: 'seller.profile_update', entityType: 'Seller', entityId: seller.id, after: Object.keys(dto) });
    return this.getMine(seller.id);
  }

  /**
   * Bank details. Changing a saved IBAN is the classic way to steal payouts with a stolen session, so it needs the
   * password again, sends approved-but-unpaid payouts back for a new check, and tells the seller by email.
   */
  async updateBank(seller: SellerContext, dto: UpdateBankDto, actorId: string) {
    const iban = normalizeIban(dto.iban);
    if (!isValidIban(iban)) throw new BadRequestException('IBAN is not valid. Check it on your bank statement.');
    const current = await this.prisma.seller.findUniqueOrThrow({ where: { id: seller.id }, select: { ibanEncrypted: true } });
    const changing = !!current.ibanEncrypted && this.crypto.decrypt(current.ibanEncrypted) !== iban;
    if (changing) {
      const user = await this.prisma.user.findUniqueOrThrow({ where: { id: actorId }, select: { passwordHash: true } });
      if (!user.passwordHash) {
        throw new ForbiddenException({ message: 'Set a password for your account first (Forgot password), then change your bank details.', reason: 'PASSWORD_NEEDED' });
      }
      if (!dto.currentPassword || !(await this.passwords.verify(user.passwordHash, dto.currentPassword))) {
        await this.audit.log({ actorId, action: 'seller.bank_update_denied', entityType: 'Seller', entityId: seller.id });
        throw new ForbiddenException({ message: 'Enter your password to change your bank details.', reason: 'PASSWORD_REQUIRED' });
      }
    }
    const held = await this.prisma.$transaction(async (tx) => {
      await tx.seller.update({
        where: { id: seller.id },
        data: { bankName: dto.bankName, accountHolder: dto.accountHolder, ibanEncrypted: this.crypto.encrypt(iban), ibanLast4: iban.slice(-4) },
      });
      if (!changing) return 0;
      const r = await tx.sellerPayout.updateMany({ where: { sellerId: seller.id, status: 'APPROVED' }, data: { status: 'REQUESTED', approvedById: null, approvedAt: null } });
      return r.count;
    });
    // always audited (never with the IBAN itself)
    await this.audit.log({ actorId, action: 'seller.bank_update', entityType: 'Seller', entityId: seller.id, after: { ibanLast4: iban.slice(-4), bankName: dto.bankName, changed: changing, payoutsSentBack: held } });
    if (changing) this.events?.emit(EVENTS.SELLER_BANK_CHANGED, { id: seller.id });
    return { bankName: dto.bankName, accountHolder: dto.accountHolder, ibanLast4: iban.slice(-4), payoutsSentBack: held };
  }

  async uploadDocument(seller: SellerContext, type: DocumentType, file: Express.Multer.File | undefined, actorId: string) {
    const f = validateUpload(file, 'document');
    const count = await this.prisma.sellerDocument.count({ where: { sellerId: seller.id } });
    if (count >= MAX_DOCUMENTS) throw new BadRequestException('Too many documents. Contact support.');

    const key = `sellers/${seller.id}/documents/${randomUUID()}.${f.ext}`;
    await this.storage.put('private', key, f.buffer, f.mime);
    const doc = await this.prisma.sellerDocument.create({
      data: { sellerId: seller.id, type, fileKey: key, mimeType: f.mime },
      select: { id: true, type: true, status: true, createdAt: true },
    });
    await this.audit.log({ actorId, action: 'seller.document_upload', entityType: 'SellerDocument', entityId: doc.id, after: { type } });
    return doc;
  }

  async uploadStoreImage(seller: SellerContext, kind: 'logo' | 'banner', file: Express.Multer.File | undefined, actorId?: string) {
    const f = validateUpload(file, 'image');
    const store = await this.prisma.store.findUniqueOrThrow({ where: { sellerId: seller.id }, select: { id: true, logoKey: true, bannerKey: true } });
    const key = `stores/${store.id}/${kind}-${randomUUID()}.${f.ext}`;
    await this.storage.put('public', key, f.buffer, f.mime);
    const old = kind === 'logo' ? store.logoKey : store.bannerKey;
    await this.prisma.store.update({ where: { id: store.id }, data: kind === 'logo' ? { logoKey: key } : { bannerKey: key } });
    if (old) await this.storage.delete('public', old).catch(() => undefined);
    await this.audit.log({ actorId: actorId ?? null, action: `store.${kind}_update`, entityType: 'Store', entityId: store.id, before: { key: old }, after: { key } });
    return { url: this.storage.publicUrl(key) };
  }

  async submitForReview(seller: SellerContext, actorId: string) {
    if (!['PENDING', 'REJECTED'].includes(seller.status)) {
      throw new BadRequestException(seller.status === 'UNDER_REVIEW' ? 'Application is already under review' : 'Nothing to submit');
    }
    const s = await this.prisma.seller.findUniqueOrThrow({
      where: { id: seller.id },
      select: { ibanEncrypted: true, commercialRegNo: true, documents: { select: { type: true, status: true } } },
    });
    const hasPickup = !!(await this.pickupOf(seller.id));
    const missing = this.checklist({ hasBank: !!s.ibanEncrypted, commercialRegNo: s.commercialRegNo, documents: s.documents, hasPickup }).filter((c) => !c.done).map((c) => c.label);
    if (missing.length) throw new BadRequestException({ message: 'Application is incomplete', missing });

    await this.prisma.seller.update({ where: { id: seller.id }, data: { status: 'UNDER_REVIEW', rejectionReason: null } });
    await this.audit.log({ actorId, action: 'seller.submit', entityType: 'Seller', entityId: seller.id });
    return { status: 'UNDER_REVIEW' as const };
  }

  /** What the seller still needs to do before submitting. Shown as a checklist in the dashboard. */
  checklist(s: { hasBank: boolean; commercialRegNo: string | null; documents: { type: DocumentType; status: string }[]; hasPickup?: boolean }) {
    return [
      { key: 'cr_number', label: 'Commercial Registration number', done: !!s.commercialRegNo },
      ...REQUIRED_DOCS.map((type) => ({
        key: `doc_${type.toLowerCase()}`,
        label: `Upload ${type.replace(/_/g, ' ').toLowerCase()}`,
        done: s.documents.some((d) => d.type === type && d.status !== 'REJECTED'),
      })),
      { key: 'bank', label: 'Bank account (IBAN) for payouts', done: s.hasBank },
      { key: 'pickup', label: 'Pickup address', done: !!s.hasPickup },
    ];
  }
}
