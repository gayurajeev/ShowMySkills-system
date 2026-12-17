import SupportTicket from '../models/SupportTicket.js';
import User from '../models/User.js';
import { emailService } from '../services/emailService.js';

const defaultFaqs = [
  {
    q: 'How does skill verification work on ShowMySkills?',
    a: 'Skill verification is performed through target technical competency assessments, GitHub repository code inspections, and practical coding challenges on the Launchpad. Once verified, official competency verification and scores appear on your profile and applications.',
    category: 'Verification',
  },
  {
    q: 'Are paid plans required to apply for internships?',
    a: 'No! The Free Student Plan is completely free forever. You can search verified internships, apply to up to 10 openings each month, build your portfolio, and communicate with employers without any fees.',
    category: 'Billing & Plans',
  },
  {
    q: 'How do partner companies view my application?',
    a: 'When you apply to an internship, recruiters see your verified competency score, public projects, college department, and resume summary directly inside their ATS pipeline. They can review, shortlist, and message you directly.',
    category: 'Applications',
  },
  {
    q: 'How can I track my submitted applications?',
    a: 'You can track your application status under the Internships section (Saved / Applied tab) and view real-time recruiter updates in your Notifications bell and Chats tab.',
    category: 'Applications',
  },
  {
    q: 'How do I link my college Training & Placement Cell (TPO)?',
    a: 'Enter your university name during profile setup. If your institution is accredited on ShowMySkills, your verified test scores and placement achievements will automatically synchronize with your college placement dashboard.',
    category: 'University Relations',
  },
];

export const supportController = {
  // Submit support ticket or contact message
  submitTicket: async (req, res, next) => {
    try {
      let { name, email, category, subject, message } = req.body || {};

      let userId = req.user?.id || null;
      if (userId && (!name || !email)) {
        const authUser = await User.findById(userId).select('name email companyProfile.companyName').lean();
        if (authUser) {
          if (!name) name = authUser.companyProfile?.companyName || authUser.name || '';
          if (!email) email = authUser.email || '';
        }
      }

      if (!name || !email || !subject || !message) {
        return res.status(400).json({
          success: false,
          message: 'Name, email, subject, and message are required fields',
        });
      }

      // Associate with registered user account if authenticated or email matches
      if (!userId && email) {
        const existingUser = await User.findOne({ email: email.toLowerCase().trim() }).select('_id');
        if (existingUser) {
          userId = existingUser._id;
        }
      }

      const ticket = await SupportTicket.create({
        name: name.trim(),
        email: email.toLowerCase().trim(),
        userId,
        category: category || 'General Inquiry',
        subject: subject.trim(),
        message: message.trim(),
        status: 'new',
        statusHistory: [
          {
            status: 'new',
            changedBy: name.trim(),
            changedById: userId,
            changedAt: new Date(),
            notes: 'Ticket submitted by user',
          },
        ],
      });

      await emailService
        .sendSupportInquiryEmail({
          ticketId: ticket._id,
          name: ticket.name,
          email: ticket.email,
          category: ticket.category,
          subject: ticket.subject,
          message: ticket.message,
        })
        .catch((err) => {
          console.warn('[SupportController] Failed to send support inquiry email:', err?.message || err);
        });

      res.status(201).json({
        success: true,
        message: 'Your inquiry has been received. Our team will contact you within 24 hours.',
        data: ticket,
      });
    } catch (error) {
      next(error);
    }
  },

  // Get tickets submitted by the authenticated user
  getMyTickets: async (req, res, next) => {
    try {
      const userId = req.user.id;
      const userEmail = req.user.email ? req.user.email.toLowerCase().trim() : '';

      const query = {
        $or: [{ userId }],
      };
      if (userEmail) {
        query.$or.push({ email: userEmail });
      }

      const tickets = await SupportTicket.find(query).sort({ createdAt: -1 });

      res.json({
        success: true,
        data: tickets,
      });
    } catch (error) {
      next(error);
    }
  },

  // Get FAQs list with search/category support
  getFaqs: async (req, res, next) => {
    try {
      const { search } = req.query;
      let faqs = defaultFaqs;

      if (search) {
        const query = search.toLowerCase();
        faqs = faqs.filter(
          (f) => f.q.toLowerCase().includes(query) || f.a.toLowerCase().includes(query)
        );
      }

      res.json({
        success: true,
        data: faqs,
      });
    } catch (error) {
      next(error);
    }
  },
};
