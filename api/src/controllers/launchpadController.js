import LaunchpadItem from '../models/LaunchpadItem.js';
import { canManageLaunchpad } from '../utils/ambassadorAuth.js';

export const launchpadController = {
  // List all launchpad programs with search and filters
  list: async (req, res, next) => {
    try {
      const { search, skill, batch, page = 1, limit = 20 } = req.query;
      const filter = {};

      if (batch) {
        filter.batchYear = new RegExp(batch, 'i');
      }

      if (skill) {
        filter.skills = new RegExp(skill, 'i');
      }

      if (search) {
        const regex = new RegExp(search, 'i');
        filter.$or = [
          { position: regex },
          { company: regex },
          { skills: regex },
          { oneLiner: regex },
        ];
      }

      const safePage = Math.max(1, Number(page) || 1);
      const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
      const skip = (safePage - 1) * safeLimit;

      const [items, total] = await Promise.all([
        LaunchpadItem.find(filter)
          .sort({ createdAt: -1, _id: -1 })
          .skip(skip)
          .limit(safeLimit)
          .lean(),
        LaunchpadItem.countDocuments(filter),
      ]);

      res.json({
        success: true,
        data: items,
        pagination: {
          page: safePage,
          limit: safeLimit,
          total,
          totalPages: Math.ceil(total / safeLimit),
        },
      });
    } catch (error) {
      next(error);
    }
  },

  // Get details of a single launchpad opportunity
  getById: async (req, res, next) => {
    try {
      const item = await LaunchpadItem.findById(req.params.id);
      if (!item) {
        return res.status(404).json({ success: false, message: 'Launchpad opportunity not found' });
      }
      res.json({ success: true, data: item });
    } catch (error) {
      next(error);
    }
  },

  // Record application link click telemetry
  recordClick: async (req, res, next) => {
    try {
      const item = await LaunchpadItem.findOneAndUpdate(
        { _id:req.params.id, ...(req.user.role === 'ambassador' && {createdBy:req.user.id}) },
        { $inc: { clickCount: 1 } },
        { new: true }
      );
      if (!item) {
        return res.status(404).json({ success: false, message: 'Opportunity not found' });
      }
      res.json({ success: true, clicks: item.clickCount });
    } catch (error) {
      next(error);
    }
  },

  // Create a new launchpad opportunity (Admin or verified Campus Ambassador)
  create: async (req, res, next) => {
    try {
      if (!(await canManageLaunchpad(req.user))) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: Only administrators or verified Campus Ambassadors can create launchpad opportunities',
        });
      }

      const {
        position,
        company,
        location,
        stipend,
        duration,
        disciplines,
        workMode,
        stipendType,
        batchYear,
        skills,
        allSkills,
        oneLiner,
        about,
        perks,
        applyUrl,
        logoType,
        displayOrder,
        featured,
        isVerified,
      } = req.body || {};

      const item = await LaunchpadItem.create({
        createdBy:req.user.id,
        position,
        company,
        location,
        stipend: stipend || 'Competitive',
        duration: duration || '',
        disciplines: Array.isArray(disciplines) ? disciplines : [],
        workMode: typeof workMode === 'string' ? workMode : '',
        stipendType: typeof stipendType === 'string' ? stipendType : '',
        batchYear,
        skills: Array.isArray(skills) ? skills : [],
        allSkills: Array.isArray(allSkills) ? allSkills : Array.isArray(skills) ? skills : [],
        oneLiner,
        about,
        perks: perks || '',
        applyUrl,
        logoType: logoType || 'generic',
        displayOrder: Number.isFinite(Number(displayOrder)) ? Number(displayOrder) : 0,
        featured: Boolean(featured),
        isVerified: isVerified !== undefined ? Boolean(isVerified) : true,
      });
      res.status(201).json({ success: true, data: item });
    } catch (error) {
      next(error);
    }
  },

  // Update an existing launchpad opportunity (Admin or verified Campus Ambassador)
  update: async (req, res, next) => {
    try {
      if (!(await canManageLaunchpad(req.user))) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: Only administrators or verified Campus Ambassadors can update launchpad opportunities',
        });
      }

      const allowedFields = [
        'position',
        'company',
        'oneLiner',
        'location',
        'stipend',
        'duration',
        'disciplines',
        'workMode',
        'stipendType',
        'logoType',
        'displayOrder',
        'applyUrl',
        'skills',
        'allSkills',
        'about',
        'perks',
        'batchYear',
        'isVerified',
        'featured',
      ];
      const updates = {};
      for (const field of allowedFields) {
        if (req.body && Object.prototype.hasOwnProperty.call(req.body, field)) {
          updates[field] = req.body[field];
        }
      }

      const item = await LaunchpadItem.findOneAndUpdate(
        { _id:req.params.id, ...(req.user.role === 'ambassador' && {createdBy:req.user.id}) },
        { $set: updates },
        { new: true, runValidators: true }
      );
      if (!item) {
        return res.status(404).json({ success: false, message: 'Launchpad opportunity not found' });
      }

      res.json({ success: true, data: item });
    } catch (error) {
      next(error);
    }
  },

  // Delete a launchpad opportunity (Admin or verified Campus Ambassador)
  remove: async (req, res, next) => {
    try {
      if (!(await canManageLaunchpad(req.user))) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: Only administrators or verified Campus Ambassadors can delete launchpad opportunities',
        });
      }

      const item = await LaunchpadItem.findOneAndDelete({ _id:req.params.id, ...(req.user.role === 'ambassador' && {createdBy:req.user.id}) });
      if (!item) {
        return res.status(404).json({ success: false, message: 'Launchpad opportunity not found' });
      }

      res.json({ success: true, message: 'Launchpad opportunity deleted' });
    } catch (error) {
      next(error);
    }
  },
};
