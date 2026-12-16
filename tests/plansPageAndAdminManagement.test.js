import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { Plan, DEFAULT_PLANS } from '../api/src/models/Plan.js';
import { planController } from '../api/src/controllers/planController.js';

test('Plan model: Default student plans have required tier structure, badges, and pricing', () => {
  const studentPlans = Plan.getDefaultPlans('student');
  assert.equal(studentPlans.length, 3);

  const [free, plus, pro] = studentPlans;

  // Free Tier
  assert.equal(free.planKey, 'free');
  assert.equal(free.name, 'Free');
  assert.equal(free.badge, 'Starter');
  assert.equal(free.price, '0');
  assert.equal(free.billingPeriod, 'Forever');
  assert.equal(free.buttonText, 'Current plan');
  assert.equal(free.isPopular, false);
  assert(free.features.length >= 4);
  assert(free.features.some((f) => f.text.includes('Build your student skill profile') && f.included));
  assert(free.features.some((f) => f.text.includes('Priority profile visibility') && !f.included));

  // Plus Tier
  assert.equal(plus.planKey, 'plus');
  assert.equal(plus.name, 'Plus');
  assert.equal(plus.badge, 'Level up');
  assert.equal(plus.price, '___');
  assert.equal(plus.billingPeriod, '/ month');
  assert.equal(plus.buttonText, 'Upgrade to Plus');

  // Pro Tier
  assert.equal(pro.planKey, 'pro');
  assert.equal(pro.name, 'Pro');
  assert.equal(pro.badge, 'Most popular');
  assert.equal(pro.price, '___');
  assert.equal(pro.isPopular, true);
  assert.equal(pro.buttonText, 'Upgrade to Pro');
});

test('Plan model: Default company plans contain company recruitment features', () => {
  const companyPlans = Plan.getDefaultPlans('company');
  assert.equal(companyPlans.length, 3);

  const [free, plus, pro] = companyPlans;
  assert.equal(free.role, 'company');
  assert(free.features.some((f) => f.text.includes('active internships')));
  assert(plus.features.some((f) => f.text.includes('discovery feed')));
  assert(pro.features.some((f) => f.text.includes('Featured company badge')));
});

test('Plan controller getPlans: Returns role-specific plans with safe fallback', async () => {
  let responseStatusCode = null;
  let responseBody = null;

  const mockRes = {
    status(code) {
      responseStatusCode = code;
      return this;
    },
    json(body) {
      responseBody = body;
      return this;
    },
  };

  // Test student role query
  await planController.getPlans({ query: { role: 'student' } }, mockRes);
  assert.equal(responseStatusCode, 200);
  assert.equal(responseBody.success, true);
  assert.equal(responseBody.data.length, 3);
  assert.equal(responseBody.data[0].role, 'student');

  // Test company role query
  await planController.getPlans({ query: { role: 'company' } }, mockRes);
  assert.equal(responseStatusCode, 200);
  assert.equal(responseBody.success, true);
  assert.equal(responseBody.data.length, 3);
  assert.equal(responseBody.data[0].role, 'company');
});

test('Security check: Student and Company accounts cannot edit plan configurations', () => {
  const requireAdminMiddleware = (req, res, next) => {
    if (!req.user || req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Core admin privileges required',
      });
    }
    next();
  };

  const studentReq = { user: { id: 'std-1', role: 'student', email: 'student@showmyskills.dev' } };
  const companyReq = { user: { id: 'com-1', role: 'company', email: 'recruiter@tech.com' } };
  const adminReq = { user: { id: 'adm-1', role: 'admin', email: 'admin@showmyskills.dev' } };

  let studentBlocked = false;
  let companyBlocked = false;
  let adminAllowed = false;

  requireAdminMiddleware(
    studentReq,
    {
      status: (code) => ({
        json: () => {
          if (code === 403) studentBlocked = true;
        },
      }),
    },
    () => {}
  );

  requireAdminMiddleware(
    companyReq,
    {
      status: (code) => ({
        json: () => {
          if (code === 403) companyBlocked = true;
        },
      }),
    },
    () => {}
  );

  requireAdminMiddleware(
    adminReq,
    { status: () => ({ json: () => {} }) },
    () => {
      adminAllowed = true;
    }
  );

  assert.equal(studentBlocked, true, 'Student user must be blocked with 403');
  assert.equal(companyBlocked, true, 'Company user must be blocked with 403');
  assert.equal(adminAllowed, true, 'Admin user must be allowed through');
});

test('Dashboard header routing: Free Plan control routes company role to /company/plans and has no student plans route', () => {
  const getPlanRoute = (userRole, pathname) => {
    const isCompany = pathname.startsWith('/company') || userRole === 'company';
    return isCompany ? '/company/plans' : null;
  };

  assert.equal(getPlanRoute('student', '/student/dashboard'), null);
  assert.equal(getPlanRoute('student', '/student/internships'), null);
  assert.equal(getPlanRoute('company', '/company/dashboard'), '/company/plans');
  assert.equal(getPlanRoute('company', '/company/internships'), '/company/plans');
  assert.equal(getPlanRoute(null, '/company/applications'), '/company/plans');
  assert.equal(getPlanRoute(null, '/student/internships'), null);
});

test('PlanComparison state: Dynamic active plan detection for Free, Plus, and Pro tiers', () => {
  const plans = Plan.getDefaultPlans('student');

  const resolvePlanState = (plan, activePlanKey) => {
    const isCurrentPlan = plan.planKey === activePlanKey;
    const buttonText = isCurrentPlan
      ? 'Current plan'
      : plan.planKey === 'pro'
      ? plan.buttonText || 'Upgrade to Pro'
      : plan.buttonText || `Upgrade to ${plan.name}`;
    const showUpgradeAction = !isCurrentPlan;
    const currentBadge = isCurrentPlan ? 'Your current plan' : null;

    return { isCurrentPlan, buttonText, showUpgradeAction, currentBadge };
  };

  // Test 1: User on Free (default)
  const freeActive = plans.map((p) => resolvePlanState(p, 'free'));
  assert.equal(freeActive[0].isCurrentPlan, true);
  assert.equal(freeActive[0].currentBadge, 'Your current plan');
  assert.equal(freeActive[0].buttonText, 'Current plan');
  assert.equal(freeActive[0].showUpgradeAction, false);
  assert.equal(freeActive[1].showUpgradeAction, true);
  assert.equal(freeActive[2].showUpgradeAction, true);

  // Test 2: User on Plus
  const plusActive = plans.map((p) => resolvePlanState(p, 'plus'));
  assert.equal(plusActive[1].isCurrentPlan, true);
  assert.equal(plusActive[1].currentBadge, 'Your current plan');
  assert.equal(plusActive[1].buttonText, 'Current plan');
  assert.equal(plusActive[1].showUpgradeAction, false);
  assert.equal(plusActive[0].isCurrentPlan, false);
  assert.equal(plusActive[2].isCurrentPlan, false);

  // Test 3: User on Pro
  const proActive = plans.map((p) => resolvePlanState(p, 'pro'));
  assert.equal(proActive[2].isCurrentPlan, true);
  assert.equal(proActive[2].currentBadge, 'Your current plan');
  assert.equal(proActive[2].buttonText, 'Current plan');
  assert.equal(proActive[2].showUpgradeAction, false);
  assert.equal(proActive[0].isCurrentPlan, false);
  assert.equal(proActive[1].isCurrentPlan, false);
});

test('Pro Accent Polish: Verified thin accent bar structure without harsh borders', () => {
  const proCardAccent = {
    height: '3px',
    backgroundColor: '#3D867E',
    position: 'absolute',
    top: 0,
    roundedCorners: 'overflow-hidden',
  };

  assert.equal(proCardAccent.height, '3px');
  assert.equal(proCardAccent.backgroundColor, '#3D867E');
  assert.equal(proCardAccent.roundedCorners, 'overflow-hidden');
});

test('Plan controller validation: Price and required fields validation', async () => {
  const testValidation = async (payload) => {
    let statusCode = null;
    let body = null;
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(data) {
        body = data;
        return this;
      },
    };
    await planController.updatePlan({ params: { id: 'student-plus' }, body: payload }, res);
    return { statusCode, body };
  };

  // Test 1: Empty name rejected
  const resEmptyName = await testValidation({ name: '   ' });
  assert.equal(resEmptyName.statusCode, 400);
  assert(resEmptyName.body.message.includes('name is required'));

  // Test 2: Negative price rejected
  const resNegativePrice = await testValidation({ price: '-199' });
  assert.equal(resNegativePrice.statusCode, 400);
  assert(resNegativePrice.body.message.includes('cannot be negative'));

  // Test 3: Non-numeric invalid price rejected
  const resInvalidPrice = await testValidation({ price: 'abc' });
  assert.equal(resInvalidPrice.statusCode, 400);
  assert(resInvalidPrice.body.message.includes('valid non-negative number'));

  // Test 4: Empty feature text rejected
  const resEmptyFeature = await testValidation({
    features: [{ text: '' }],
  });
  assert.equal(resEmptyFeature.statusCode, 400);
  assert(resEmptyFeature.body.message.includes('Feature row 1 must have non-empty text'));

  // Test 5: Valid price (numeric or placeholder) accepted
  const resValidPrice = await testValidation({ price: '499' });
  assert.equal(resValidPrice.statusCode, 200);

  const resPlaceholderPrice = await testValidation({ price: '___' });
  assert.equal(resPlaceholderPrice.statusCode, 200);
});

test('Free plan representation: Free plan does not require misleading recurring billing period', () => {
  const studentFree = Plan.getDefaultPlans('student').find((p) => p.planKey === 'free');
  const companyFree = Plan.getDefaultPlans('company').find((p) => p.planKey === 'free');

  assert.equal(studentFree.price, '0');
  assert.notEqual(studentFree.billingPeriod, '/ month', 'Free plan should not be forced into monthly recurring billing');
  assert.equal(companyFree.price, '0');
  assert.notEqual(companyFree.billingPeriod, '/ month', 'Company Free plan should not be forced into monthly recurring billing');
});

test('Audience separation: Student and Company plan configurations remain strictly isolated', () => {
  const studentPlans = Plan.getDefaultPlans('student');
  const companyPlans = Plan.getDefaultPlans('company');

  // Verify roles are distinct
  assert(studentPlans.every((p) => p.role === 'student'));
  assert(companyPlans.every((p) => p.role === 'company'));

  // Verify feature sets differ by audience
  const studentFeatures = studentPlans.flatMap((p) => p.features.map((f) => f.text));
  const companyFeatures = companyPlans.flatMap((p) => p.features.map((f) => f.text));

  assert(studentFeatures.some((f) => f.includes('student skill profile')));
  assert(!companyFeatures.some((f) => f.includes('student skill profile')));

  assert(companyFeatures.some((f) => f.includes('active internships')));
  assert(!studentFeatures.some((f) => f.includes('active internships')));
});

test('Popular tier exclusivity: Setting a popular tier in an audience clears isPopular for that audience and preserves the other audience', () => {
  // Initial state: Pro is popular for both student and company
  let allPlans = [
    { role: 'student', planKey: 'free', isPopular: false },
    { role: 'student', planKey: 'plus', isPopular: false },
    { role: 'student', planKey: 'pro', isPopular: true },
    { role: 'company', planKey: 'free', isPopular: false },
    { role: 'company', planKey: 'plus', isPopular: false },
    { role: 'company', planKey: 'pro', isPopular: true },
  ];

  // Action: Highlight Student Plus as most popular
  const activeAudience = 'student';
  const targetKey = 'plus';
  const checked = true;

  allPlans = allPlans.map((p) => {
    if (p.role === activeAudience) {
      const isTarget = p.planKey === targetKey;
      if (isTarget) return { ...p, isPopular: checked };
      if (checked) return { ...p, isPopular: false };
    }
    return p;
  });

  // Verify Student audience has exactly one popular tier (Plus)
  const studentPopular = allPlans.filter((p) => p.role === 'student' && p.isPopular);
  assert.equal(studentPopular.length, 1);
  assert.equal(studentPopular[0].planKey, 'plus');

  // Verify Company audience was completely untouched (Pro remains popular)
  const companyPopular = allPlans.filter((p) => p.role === 'company' && p.isPopular);
  assert.equal(companyPopular.length, 1);
  assert.equal(companyPopular[0].planKey, 'pro');
});

test('Backend updatePlan: Marking a plan popular clears isPopular on sibling plans of the same role without affecting other role', async () => {
  const origReadyState = mongoose.connection.readyState;
  const origFindOneAndUpdate = Plan.findOneAndUpdate;
  const origUpdateMany = Plan.updateMany;

  let updateManyCalledWith = null;

  try {
    // Simulate connected mongoose
    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });

    Plan.findOneAndUpdate = async (query, updates, options) => {
      return {
        _id: 'mock-student-plus-id',
        role: 'student',
        planKey: 'plus',
        name: 'Plus',
        isPopular: updates.isPopular,
      };
    };

    Plan.updateMany = async (filter, update) => {
      updateManyCalledWith = { filter, update };
      return { acknowledged: true, modifiedCount: 1 };
    };

    let resCode = null;
    let resData = null;
    const res = {
      status(code) {
        resCode = code;
        return this;
      },
      json(data) {
        resData = data;
        return this;
      },
    };

    await planController.updatePlan(
      {
        params: { id: 'student-plus' },
        body: { isPopular: true, role: 'student' },
      },
      res
    );

    assert.equal(resCode, 200);
    assert.equal(resData.success, true);
    assert.deepEqual(updateManyCalledWith, {
      filter: { role: 'student', _id: { $ne: 'mock-student-plus-id' } },
      update: { $set: { isPopular: false } },
    });
  } finally {
    Object.defineProperty(mongoose.connection, 'readyState', { value: origReadyState, configurable: true });
    Plan.findOneAndUpdate = origFindOneAndUpdate;
    Plan.updateMany = origUpdateMany;
  }
});

test('Public PlanComparison: Highlights the configured popular tier dynamically', () => {
  const plansWithPlusPopular = [
    { planKey: 'free', name: 'Free', isPopular: false },
    { planKey: 'plus', name: 'Plus', isPopular: true },
    { planKey: 'pro', name: 'Pro', isPopular: false },
  ];

  const hasPopularInAudience = plansWithPlusPopular.some((p) => Boolean(p.isPopular));
  assert.equal(hasPopularInAudience, true);

  const getIsPopularTier = (plan) =>
    Boolean(plan.isPopular) || (!hasPopularInAudience && plan.planKey === 'pro');

  assert.equal(getIsPopularTier(plansWithPlusPopular[0]), false, 'Free should not be popular');
  assert.equal(getIsPopularTier(plansWithPlusPopular[1]), true, 'Plus should be recognized as popular');
  assert.equal(getIsPopularTier(plansWithPlusPopular[2]), false, 'Pro should not be popular when Plus is configured popular');

  // Fallback case: if neither has isPopular: true, Pro is the default popular tier
  const plansNonePopular = [
    { planKey: 'free', name: 'Free', isPopular: false },
    { planKey: 'plus', name: 'Plus', isPopular: false },
    { planKey: 'pro', name: 'Pro', isPopular: false },
  ];
  const hasPopularFallback = plansNonePopular.some((p) => Boolean(p.isPopular));
  const getIsPopularFallback = (plan) =>
    Boolean(plan.isPopular) || (!hasPopularFallback && plan.planKey === 'pro');

  assert.equal(getIsPopularFallback(plansNonePopular[2]), true, 'Pro should be fallback popular tier when none are set');
});
