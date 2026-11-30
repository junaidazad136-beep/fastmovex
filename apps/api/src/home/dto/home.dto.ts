import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsLatitude, IsLongitude, IsOptional, Matches, Max, Min, ValidateIf } from 'class-validator';

export class HomeQueryDto {
  @ApiPropertyOptional({ example: 25.2854 }) @ValidateIf((o: HomeQueryDto) => o.lng !== undefined || o.lat !== undefined)
  @Type(() => Number) @IsLatitude() lat?: number;
  @ApiPropertyOptional({ example: 51.531 }) @ValidateIf((o: HomeQueryDto) => o.lat !== undefined || o.lng !== undefined)
  @Type(() => Number) @IsLongitude() lng?: number;
}


export class ForYouQueryDto {
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) page?: number;
  @ApiPropertyOptional({ default: 20, maximum: 40 }) @IsOptional() @Type(() => Number) @IsInt() @Min(4) @Max(40) limit?: number;
  @ApiPropertyOptional({ example: 'electronics', description: 'Only this category (and below)' }) @IsOptional() @Matches(/^[a-z0-9-]{1,80}$/) category?: string;
  @ApiPropertyOptional({ description: 'Product ids already on the page (comma separated, up to 60): left out of the feed' })
  @IsOptional() @Matches(/^[0-9a-f-]{36}(,[0-9a-f-]{36}){0,59}$/i) exclude?: string;
}
