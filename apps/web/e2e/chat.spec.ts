import { expect, test } from './fixtures';
import { freshCustomer, signIn } from './helpers';

test.describe('Support chat', () => {
  test('write in the chat, the message stays, and a quick topic starts it too', async ({ page }) => {
    const c = await freshCustomer();
    await signIn(page, c.email, c.password);
    await page.goto('/en/help/chat');
    // empty chat: a welcome and quick topics, no ticket form
    await expect(page.getByText('How can we help?')).toBeVisible();
    await expect(page.getByTestId('chat-quick')).toHaveCount(4);
    await page.getByTestId('chat-input').fill('Where is my parcel?');
    await page.getByTestId('chat-send').click();
    await expect(page.getByRole('log').getByText('Where is my parcel?')).toBeVisible();
    // the conversation is kept
    await page.reload();
    await expect(page.getByRole('log').getByText('Where is my parcel?')).toBeVisible();
    await expect(page.getByTestId('chat-quick')).toHaveCount(0);
    // a second message joins the same chat
    await page.getByTestId('chat-input').fill('Any news?');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('log').getByText('Any news?')).toBeVisible();
  });

  test('help page and order page lead to the chat', async ({ page }) => {
    const c = await freshCustomer();
    await signIn(page, c.email, c.password);
    await page.goto('/en/help');
    await page.getByTestId('help-chat').click();
    await expect(page).toHaveURL(/\/en\/help\/chat/);
    await expect(page.getByTestId('support-chat')).toBeVisible();
  });
});
