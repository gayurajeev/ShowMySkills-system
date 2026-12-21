import mongoose from 'mongoose';
import Internship from '../models/Internship.js';
import Application from '../models/Application.js';
import InternshipAction from '../models/InternshipAction.js';
import User from '../models/User.js';
import {
  normalizeAndValidateQuestions,
  cloneQuestionList,
} from '../utils/applicationQuestions.js';
import {
  applyEffectiveInternshipStatus,
  isInternshipDeadlinePassed,
  normalizeApplicationDeadline,
} from '../utils/internshipDeadline.js';
import {
  getCompanyProfilePath,
  slugifyCompanyHandle,
} from '../utils/companyHandle.js';

const COMPANY_ENRICH_SELECT =
  '_id username name role location profileIcon companyProfile.companyName companyProfile.logo companyProfile.tagline companyProfile.aboutCompany companyProfile.website companyProfile.isVerified';

const attachCompanyMetadata = (item, companyUser = null) => {
  if (!item || typeof item !== 'object') return item;
  const cp = companyUser?.companyProfile || {};
  const resolvedName = item.company || cp.companyName || companyUser?.name || '';
  const companyUsername = companyUser?.username || slugifyCompanyHandle(resolvedName);
  const companyProfileUrl = getCompanyProfilePath(companyUsername);
  const companyLogo = item.companyLogo || cp.logo || companyUser?.profileIcon || '';
  const about = item.about || cp.aboutCompany || '';

  return {
    ...item,
    companyLogo,
    about,
    companyUsername,
    companyHandle: companyUsername ? `@${companyUsername}` : '',
    companyProfileUrl,
    companyTagline: cp.tagline || '',
    companyWebsite: cp.website || '',
    companyLocation: companyUser?.location || '',
    isVerified: Boolean(item.isVerified || cp.isVerified),
  };
};

export const enrichInternshipsWithCompanyProfiles = async (items = []) => {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return list;

  const isFindMocked = User.find !== mongoose.Model.find;
  if (mongoose.connection?.readyState !== 1 && !isFindMocked) {
    return list.map((item) => attachCompanyMetadata(item, null));
  }

  const postedByIds = [
    ...new Set(
      list
        .map((item) => {
          const raw =
            typeof item?.postedBy === 'object' && item.postedBy !== null
              ? item.postedBy._id || item.postedBy.id
              : item?.postedBy;
          const id = raw ? String(raw) : '';
          return /^[a-f\d]{24}$/i.test(id) ? id : '';
        })
        .filter(Boolean)
    ),
  ];

  const companyNames = [
    ...new Set(
      list
        .map((item) => String(item?.company || '').trim())
        .filter(Boolean)
    ),
  ];

  const orClauses = [];
  if (postedByIds.length) {
    orClauses.push({ _id: { $in: postedByIds } });
  }
  if (companyNames.length) {
    const nameRegexes = companyNames.map(
      (name) => new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')
    );
    orClauses.push({
      role: 'company',
      $or: [
        { 'companyProfile.companyName': { $in: nameRegexes } },
        { name: { $in: nameRegexes } },
      ],
    });
  }

  if (!orClauses.length) {
    return list.map((item) => attachCompanyMetadata(item, null));
  }

  const query = User.find(orClauses.length === 1 ? orClauses[0] : { $or: orClauses });
  const selected = typeof query?.select === 'function' ? query.select(COMPANY_ENRICH_SELECT) : query;
  const companies = await (typeof selected?.lean === 'function' ? selected.lean() : selected).catch(
    () => []
  );

  const byId = new Map();
  const byName = new Map();
  for (const company of Array.isArray(companies) ? companies : []) {
    if (company?._id) byId.set(String(company._id), company);
    const cpName = String(company?.companyProfile?.companyName || '').trim().toLowerCase();
    const accName = String(company?.name || '').trim().toLowerCase();
    if (cpName && !byName.has(cpName)) byName.set(cpName, company);
    if (accName && !byName.has(accName)) byName.set(accName, company);
  }

  return list.map((item) => {
    const rawPostedBy =
      typeof item?.postedBy === 'object' && item.postedBy !== null
        ? item.postedBy._id || item.postedBy.id
        : item?.postedBy;
    const postedByKey = rawPostedBy ? String(rawPostedBy) : '';
    const nameKey = String(item?.company || '').trim().toLowerCase();

    const matchedById = postedByKey ? byId.get(postedByKey) : null;
    const matchedByName = nameKey ? byName.get(nameKey) : null;
    const matched =
      matchedById?.role === 'company'
        ? matchedById
        : matchedByName || matchedById || null;

    return attachCompanyMetadata(item, matched);
  });
};

export const getInternships = async (query, referenceDate = new Date()) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(query.limit) || 10));
  const now = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);

  const filter = {};
  const andConditions = [];

  // Status filter (defaults to active + non-expired unless specified e.g. for admin or company)
  if (query.status) {
    if (query.status === 'active') {
      filter.status = 'active';
      andConditions.push({
        $or: [
          { applicationDeadline: null },
          { applicationDeadline: { $exists: false } },
          { applicationDeadline: { $gte: now } },
        ],
      });
    } else if (query.status === 'closed') {
      filter.status = 'closed';
    } else if (query.status !== 'all') {
      filter.status = query.status;
    }
  } else {
    filter.status = 'active';
    andConditions.push({
      $or: [
        { applicationDeadline: null },
        { applicationDeadline: { $exists: false } },
        { applicationDeadline: { $gte: now } },
      ],
    });
  }

  if (query.mode) {
    const mode = String(query.mode).toLowerCase();
    if (['remote', 'onsite', 'hybrid'].includes(mode)) {
      filter.mode = mode;
    }
  }

  if (query.company) {
    filter.company = new RegExp(String(query.company).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  }

  if (query.postedBy) {
    filter.postedBy = query.postedBy;
  }

  if (query.location) {
    filter.location = {
      $regex: String(query.location).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      $options: 'i',
    };
  }

  if (query.department) {
    filter.department = {
      $regex: String(query.department).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      $options: 'i',
    };
  }

  if (query.track) {
    filter.track = {
      $regex: String(query.track).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      $options: 'i',
    };
  }

  if (query.verified === 'true') {
    filter.isVerified = true;
  }

  if (query.featured === 'true') {
    filter.isFeatured = true;
  }

  if (query.skill) {
    filter.skills = {
      $in: [new RegExp(String(query.skill).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')],
    };
  }

  if (query.search) {
    const term = String(query.search).trim().slice(0, 100);
    if (term) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      andConditions.push({
        $or: [
          { role: { $regex: escaped, $options: 'i' } },
          { company: { $regex: escaped, $options: 'i' } },
          { skills: { $regex: escaped, $options: 'i' } },
          { description: { $regex: escaped, $options: 'i' } },
          { department: { $regex: escaped, $options: 'i' } },
          { track: { $regex: escaped, $options: 'i' } },
        ],
      });
    }
  }

  if (andConditions.length === 1) {
    Object.assign(filter, andConditions[0]);
  } else if (andConditions.length > 1) {
    filter.$and = andConditions;
  }

  const [rawItems, total] = await Promise.all([
    Internship.find(filter)
      .sort({ isFeatured: -1, createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Internship.countDocuments(filter),
  ]);

  const items = await enrichInternshipsWithCompanyProfiles(
    rawItems.map((item) => applyEffectiveInternshipStatus(item, now))
  );

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
    },
  };
};

export const getInternshipById = async (id, referenceDate = new Date()) => {
  if (!/^[a-f\d]{24}$/i.test(id)) {
    const error = new Error('Invalid internship ID');
    error.statusCode = 400;
    throw error;
  }

  const internship = await Internship.findById(id).lean();
  if (!internship) {
    const error = new Error('Internship not found');
    error.statusCode = 404;
    throw error;
  }
  const [enriched] = await enrichInternshipsWithCompanyProfiles([
    applyEffectiveInternshipStatus(internship, referenceDate),
  ]);
  return enriched;
};

export const getCompanyDefaultQuestions = async (companyUserId) => {
  if (!companyUserId) return [];
  const company = await User.findById(companyUserId).select('role companyProfile.defaultApplicationQuestions');
  if (!company || company.role !== 'company') {
    const error = new Error('Forbidden: Only company accounts can manage default application questions');
    error.statusCode = 403;
    throw error;
  }
  return cloneQuestionList(company.companyProfile?.defaultApplicationQuestions || []);
};

export const updateCompanyDefaultQuestions = async (companyUserId, rawQuestions) => {
  const validatedQuestions = normalizeAndValidateQuestions(rawQuestions);

  const company = await User.findById(companyUserId);
  if (!company) {
    const error = new Error('Company account not found');
    error.statusCode = 404;
    throw error;
  }
  if (company.role !== 'company') {
    const error = new Error('Forbidden: Only company accounts can manage default application questions');
    error.statusCode = 403;
    throw error;
  }

  // Updating defaults affects ONLY future postings unless a posting explicitly reloads them.
  const updated = await User.findByIdAndUpdate(
    companyUserId,
    { $set: { 'companyProfile.defaultApplicationQuestions': validatedQuestions } },
    { new: true }
  ).select('companyProfile.defaultApplicationQuestions');

  return cloneQuestionList(
    updated?.companyProfile?.defaultApplicationQuestions ?? validatedQuestions
  );
};

export const createInternship = async (data, userId = null, referenceDate = new Date()) => {
  const payload = { ...data };
  if (typeof payload.department === 'string') {
    payload.department = payload.department.trim();
  }
  if (typeof payload.track === 'string') {
    payload.track = payload.track.trim();
  }
  if (Object.prototype.hasOwnProperty.call(payload, 'applicationDeadline')) {
    const deadlineCheck = normalizeApplicationDeadline(payload.applicationDeadline);
    if (!deadlineCheck.valid) {
      const error = new Error(deadlineCheck.message);
      error.statusCode = 400;
      throw error;
    }
    payload.applicationDeadline = deadlineCheck.value;
  }

  const isFindByIdMocked = User.findById !== mongoose.Model.findById;
  let companyUser = null;
  if (userId && (mongoose.connection?.readyState === 1 || isFindByIdMocked)) {
    companyUser = await User.findById(userId);
  }

  if (companyUser) {
    if (!payload.companyLogo) {
      payload.companyLogo = companyUser.companyProfile?.logo || companyUser.profileIcon || '';
    }
    if (!payload.about && companyUser.companyProfile?.aboutCompany) {
      payload.about = companyUser.companyProfile.aboutCompany;
    }
  }

  if (payload.applicationQuestions !== undefined) {
    payload.applicationQuestions = normalizeAndValidateQuestions(payload.applicationQuestions);
    payload.usesCompanyDefaultQuestions = Boolean(payload.usesCompanyDefaultQuestions ?? false);
  } else {
    const inheritedQuestions = cloneQuestionList(
      companyUser?.companyProfile?.defaultApplicationQuestions || []
    );
    payload.applicationQuestions = inheritedQuestions;
    payload.usesCompanyDefaultQuestions = true;
  }

  const deadlinePassed = isInternshipDeadlinePassed(
    { applicationDeadline: payload.applicationDeadline },
    referenceDate
  );
  const initialStatus = deadlinePassed ? 'closed' : payload.status || 'active';

  const newInternship = await Internship.create({
    ...payload,
    postedBy: userId,
    status: initialStatus,
  });
  return newInternship;
};

export const updateInternship = async (id, data) => {
  const updatePayload = { ...data };
  if (typeof updatePayload.department === 'string') {
    updatePayload.department = updatePayload.department.trim();
  }
  if (typeof updatePayload.track === 'string') {
    updatePayload.track = updatePayload.track.trim();
  }
  if (Object.prototype.hasOwnProperty.call(updatePayload, 'applicationDeadline')) {
    const deadlineCheck = normalizeApplicationDeadline(updatePayload.applicationDeadline);
    if (!deadlineCheck.valid) {
      const error = new Error(deadlineCheck.message);
      error.statusCode = 400;
      throw error;
    }
    updatePayload.applicationDeadline = deadlineCheck.value;
  }
  if (updatePayload.applicationQuestions !== undefined) {
    updatePayload.applicationQuestions = normalizeAndValidateQuestions(
      updatePayload.applicationQuestions
    );
    if (updatePayload.usesCompanyDefaultQuestions === undefined) {
      updatePayload.usesCompanyDefaultQuestions = false;
    }
  }

  const updated = await Internship.findByIdAndUpdate(id, { $set: updatePayload }, { new: true });
  if (!updated) {
    const error = new Error('Internship not found');
    error.statusCode = 404;
    throw error;
  }
  return updated;
};

export const deleteInternship = async (id) => {
  const deleted = await Internship.findByIdAndDelete(id);
  if (!deleted) {
    const error = new Error('Internship not found');
    error.statusCode = 404;
    throw error;
  }
  // Permanently remove associated candidate application and action records
  if (mongoose.connection && mongoose.connection.readyState === 1) {
    await Application.deleteMany({ internship: id });
    await InternshipAction.deleteMany({ internship: id });
  } else if (typeof Application.deleteMany === 'function' && Application.deleteMany !== mongoose.Model?.deleteMany) {
    await Application.deleteMany({ internship: id });
    await InternshipAction.deleteMany?.({ internship: id });
  }
  return deleted;
};
