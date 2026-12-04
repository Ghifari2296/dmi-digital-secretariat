import { test, expect } from '@playwright/test';

const adminEmail = process.env.E2E_ADMIN_EMAIL || 'admin.e2e@example.test';
const adminPassword = process.env.E2E_ADMIN_PASSWORD || 'DMI-E2E-Only-Password-2026!';

test.beforeEach(async ({ request }) => {
  await expect.poll(async () => (await request.get('http://127.0.0.1:5173/api/health')).ok(), { timeout: 30_000 }).toBe(true);
});

async function signInAsAdmin(page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(adminEmail);
  await page.getByLabel('Password').fill(adminPassword);
  await page.getByRole('button', { name: /Masuk ke sistem/ }).click();
  await expect(page.getByRole('heading', { name: 'Ringkasan', exact: true })).toBeVisible();
}

test('administrator can create and open a program', async ({ page }) => {
  await signInAsAdmin(page);
  await page.getByRole('link', { name: 'Program', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Program', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Program baru/ }).click();
  await page.getByLabel('Nama program').fill('Program E2E DMI');
  await page.getByLabel('Deskripsi', { exact: true }).fill('Dibuat oleh pengujian browser otomatis.');
  await page.getByLabel('Tanggal mulai').fill('2026-01-01');
  await page.getByLabel('Tanggal selesai').fill('2026-12-31');
  await page.getByRole('button', { name: 'Simpan program' }).click();
  await expect(page.getByRole('link', { name: 'Program E2E DMI' })).toBeVisible();
  await page.getByRole('link', { name: 'Buka', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Program E2E DMI', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Anggota & PIC' })).toBeVisible();
});


for (const width of [360, 390]) {
  test('mobile users can navigate at ' + width + 'px and close the menu with Escape', async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await signInAsAdmin(page);

    const openNavigation = page.getByRole('button', { name: 'Buka navigasi' });
    await expect(openNavigation).toBeVisible();
    await openNavigation.click();

    const navigation = page.getByRole('navigation', { name: 'Navigasi utama' });
    await expect(navigation).toBeVisible();
    for (const name of ['Ringkasan', 'Program', 'Kegiatan', 'Rapat & Absensi', 'Dokumen', 'Pengguna & Akses', 'Profil & Keamanan', 'Status Sistem']) {
      await expect(navigation.getByRole('link', { name, exact: true })).toBeVisible();
    }

    await navigation.getByRole('link', { name: 'Program', exact: true }).focus();
    await page.keyboard.press('Escape');
    await expect(navigation).toHaveCount(0);
    const reopenedNavigation = page.getByRole('button', { name: 'Buka navigasi' });
    await expect(reopenedNavigation).toBeFocused();

    await reopenedNavigation.click();
    const navigationAfterReopen = page.getByRole('navigation', { name: 'Navigasi utama' });
    await navigationAfterReopen.getByRole('link', { name: 'Kegiatan', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Kegiatan', exact: true })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Navigasi utama' })).toHaveCount(0);
  });
}


test('senior-friendly typography stays readable on desktop and mobile', async ({ page }) => {
  await signInAsAdmin(page);

  const bodyStyle = await page.locator('body').evaluate(el => {
    const style = getComputedStyle(el);
    return { fontFamily: style.fontFamily, fontSize: parseFloat(style.fontSize) };
  });
  expect(bodyStyle.fontFamily).toContain('Nunito Sans');
  expect(bodyStyle.fontSize).toBeGreaterThanOrEqual(16);

  const eyebrowSize = await page.locator('.page-heading .eyebrow').evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  expect(eyebrowSize).toBeGreaterThanOrEqual(14);
  const officialLabelSize = await page.locator('.top-brand-label').evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  expect(officialLabelSize).toBeGreaterThanOrEqual(14);

  const titleSize = await page.locator('.page-heading h1').evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  expect(titleSize).toBeGreaterThanOrEqual(30);
  const navSize = await page.locator('.sidebar .nav-link').first().evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  expect(navSize).toBeGreaterThanOrEqual(15);

  await page.getByRole('link', { name: 'Program', exact: true }).click();
  await page.getByRole('button', { name: /Program baru/ }).click();
  const programName = page.getByLabel('Nama program');
  const inputStyle = await programName.evaluate(el => ({
    fontSize: parseFloat(getComputedStyle(el).fontSize),
    minHeight: parseFloat(getComputedStyle(el).minHeight),
  }));
  expect(inputStyle.fontSize).toBeGreaterThanOrEqual(16);
  expect(inputStyle.minHeight).toBeGreaterThanOrEqual(48);
  await page.getByRole('button', { name: 'Batal' }).click();

  await page.setViewportSize({ width: 390, height: 844 });
  const openNavigation = page.getByRole('button', { name: 'Buka navigasi' });
  await openNavigation.click();
  const mobileNavSize = await page.locator('.mobile-nav .nav-link').first().evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  expect(mobileNavSize).toBeGreaterThanOrEqual(15);
});


test('profile password fields can be shown and hidden on demand', async ({ page }) => {
  await signInAsAdmin(page);
  await page.getByRole('link', { name: 'Profil & Keamanan', exact: true }).click();

  const newPassword = page.getByPlaceholder('Buat password baru');
  await expect(newPassword).toHaveAttribute('type', 'password');
  const passwordControl = page.locator('.password-input-accessible').filter({ has: newPassword });
  await passwordControl.getByRole('button', { name: 'Tampilkan password' }).click();
  await expect(newPassword).toHaveAttribute('type', 'text');
  await passwordControl.getByRole('button', { name: 'Sembunyikan password' }).click();
  await expect(newPassword).toHaveAttribute('type', 'password');
});
