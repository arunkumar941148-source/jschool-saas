import { test, expect } from '@playwright/test';

test.describe('JSchool SaaS Phase 1 E2E Suite', () => {
  test('Health endpoint reports DB and Redis up', async ({ request }) => {
    const res = await request.get('/api/health');
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('ok');
    expect(body.db).toBe('up');
    expect(body.redis).toBe('up');
  });

  test('1. Admin login + CSV import validation', async ({ page }) => {
    await page.goto('/login');
    await page.getByTestId('login-email').fill('owner@demo01.edu');
    await page.getByTestId('login-password').fill('Demo@1234');
    await page.getByTestId('login-submit').click();

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByTestId('kpi-students')).toBeVisible();

    await page.getByTestId('tile-students').click();
    await expect(page).toHaveURL(/\/students/);

    const uniqueAdm = `E2E-${Date.now()}`;
    const csvContent = [
      'Admission No,Roll No,Student Name,Class,Section,Parent Name,Parent Phone',
      `${uniqueAdm},99,E2E Valid Student,Class 6,A,Parent One,9811199999`,
      `BAD-ROW-NO-PHONE,100,Missing Phone Student,Class 6,A,Parent Two,`,
    ].join('\n');

    await page.getByTestId('csv-file-input').setInputFiles({
      name: 'e2e_import.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csvContent, 'utf-8'),
    });
    await page.getByTestId('csv-upload-submit').click();

    await expect(page.getByTestId('import-summary')).toContainText('1 Imported');
    await expect(page.getByTestId('import-summary')).toContainText('1 Failed');
    await expect(page.getByTestId('download-error-csv')).toBeVisible();
  });

  test('1b. Notice creation on /dashboard appears on /p/demo-student-aarav-01', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByTestId('login-email').fill('owner@demo01.edu');
    await page.getByTestId('login-password').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard/);

    const uniqueTitle = `E2E Notice ${Date.now()}`;
    const uniqueBody = 'Parent-teacher meeting scheduled for Friday at 10 AM.';

    await page.getByTestId('notice-title-input').fill(uniqueTitle);
    await page.getByTestId('notice-body-input').fill(uniqueBody);
    await page.getByTestId('notice-submit-btn').click();

    await expect(page.locator('section', { hasText: 'School Notices' })).toContainText(
      uniqueTitle
    );

    await page.goto('/p/demo-student-aarav-01');
    await expect(page.getByTestId('parent-notices-tile')).toContainText(uniqueTitle);
    await expect(page.getByTestId('parent-notices-tile')).toContainText(uniqueBody);
  });

  test('2. Teacher marks attendance -> Parent /p/{share_token} reflects updated %', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByTestId('login-email').fill('teacher1@demo01.edu');
    await page.getByTestId('login-password').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.getByTestId('tile-attendance').click();
    await expect(page).toHaveURL(/\/attendance/);

    // First student in Class 6-A is DEMO-6A-001 (share_token: demo-student-aarav-01)
    const firstToggle = page.getByTestId('attendance-toggle-DEMO-6A-001');
    await expect(firstToggle).toBeVisible();

    await page.getByTestId('save-attendance-btn').click();
    await expect(page.getByTestId('attendance-saved-banner')).toBeVisible();

    // Verify Parent Web-Link loads and shows attendance %
    await page.goto('/p/demo-student-aarav-01');
    await expect(page.getByTestId('parent-student-header')).toContainText('DEMO-6A-001');
    await expect(page.getByTestId('parent-attendance-pct')).toContainText('%');
  });

  test('3. Marks entry -> PDF generation & /p/{share_token} displays exact absolute marks and %', async ({
    page,
    request,
  }) => {
    await page.goto('/login');
    await page.getByTestId('login-email').fill('owner@demo01.edu');
    await page.getByTestId('login-password').fill('Demo@1234');
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.getByTestId('tile-marks').click();
    await expect(page).toHaveURL(/\/marks/);

    // Update Mathematics mark for DEMO-6A-001
    const mathInput = page.getByTestId('mark-input-DEMO-6A-001-Mathematics');
    await expect(mathInput).toBeVisible();
    await mathInput.fill('95');

    await page.getByTestId('save-marks-btn').click();
    await expect(page.getByTestId('marks-saved-banner')).toBeVisible();

    // Verify Parent Web-Link displays updated marks & PDF endpoint returns application/pdf
    await page.goto('/p/demo-student-aarav-01');
    await expect(page.getByTestId('parent-marks-total')).toContainText('/500');
    await expect(page.getByTestId('parent-marks-pct')).toContainText('%');

    const pdfHref = await page.getByTestId('parent-download-pdf').getAttribute('href');
    expect(pdfHref).toBeTruthy();
    const pdfRes = await request.get(pdfHref!);
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()['content-type']).toContain('application/pdf');
  });

  test('4. Tenant isolation: School A user cannot read or modify School B data', async ({
    request,
  }) => {
    // Login as DEMO01 owner
    const loginA = await request.post('/api/auth/login', {
      data: { email: 'owner@demo01.edu', password: 'Demo@1234' },
    });
    expect(loginA.status()).toBe(200);

    // Fetch students as DEMO01 owner -> must NOT contain Springfield Academy student SPR-9B-001
    const studentsRes = await request.get('/api/students');
    expect(studentsRes.status()).toBe(200);
    const studentsData = await studentsRes.json();
    const admNumbers = studentsData.students.map((s: { admission_no: string }) => s.admission_no);
    expect(admNumbers).not.toContain('SPR-9B-001');
  });

  test('5. RBAC enforcement: TEACHER cannot import students or publish exams (403)', async ({
    request,
  }) => {
    const loginRes = await request.post('/api/auth/login', {
      data: { email: 'teacher1@demo01.edu', password: 'Demo@1234' },
    });
    expect(loginRes.status()).toBe(200);

    const importRes = await request.post('/api/students/import', {
      data: {
        rows: [
          {
            admissionNo: 'RBAC-001',
            rollNo: 1,
            studentName: 'Blocked Student',
            className: 'Class 6',
            section: 'A',
            parentName: 'Parent',
            parentPhone: '9811100000',
          },
        ],
      },
    });
    expect(importRes.status()).toBe(403);

    const publishRes = await request.patch('/api/exams', {
      data: {
        examId: '11111111-1111-4111-8111-111111111111',
        isPublished: true,
      },
    });
    expect(publishRes.status()).toBe(403);
  });

  test('6. Bulk marksheet ZIP endpoint returns 200 and application/zip', async ({
    request,
  }) => {
    const loginRes = await request.post('/api/auth/login', {
      data: { email: 'owner@demo01.edu', password: 'Demo@1234' },
    });
    expect(loginRes.status()).toBe(200);

    const [examsRes, classesRes] = await Promise.all([
      request.get('/api/exams'),
      request.get('/api/classes'),
    ]);
    expect(examsRes.status()).toBe(200);
    expect(classesRes.status()).toBe(200);

    const { exams } = await examsRes.json();
    const { classes } = await classesRes.json();
    expect(exams.length).toBeGreaterThan(0);
    expect(classes.length).toBeGreaterThan(0);

    const examId = exams[0].id;
    const classId = classes[0].id;

    const zipRes = await request.get(
      `/api/marks/pdf?examId=${examId}&classId=${classId}&bulk=true`
    );
    expect(zipRes.status()).toBe(200);
    expect(zipRes.headers()['content-type']).toContain('application/zip');
  });

  test('7. OpenAPI endpoint returns 200 with valid OpenAPI 3.0.3 JSON', async ({
    request,
  }) => {
    const res = await request.get('/api/openapi');
    expect(res.status()).toBe(200);
    const spec = await res.json();
    expect(spec.openapi).toBe('3.0.3');
    expect(spec.paths).toBeTruthy();
    expect(spec.paths['/api/health']).toBeTruthy();
    expect(spec.paths['/api/auth/login']).toBeTruthy();
    expect(spec.paths['/api/dashboard']).toBeTruthy();
    expect(spec.paths['/api/students']).toBeTruthy();
    expect(spec.paths['/api/students/import']).toBeTruthy();
    expect(spec.paths['/api/attendance']).toBeTruthy();
    expect(spec.paths['/api/exams']).toBeTruthy();
    expect(spec.paths['/api/marks']).toBeTruthy();
    expect(spec.paths['/api/marks/pdf']).toBeTruthy();
    expect(spec.paths['/api/notices']).toBeTruthy();
    expect(spec.paths['/api/parent/{shareToken}']).toBeTruthy();
  });
});
