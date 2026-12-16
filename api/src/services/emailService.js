import { sendEmail, getEmailConfig } from '../emails/email.service.js';
import { EMAIL_BRAND, EMAIL_SUBJECTS, EMAIL_TEMPLATES } from '../emails/email.constants.js';
import { ROLE_METADATA } from '../emails/roleNormalization.js';

function getAppUrl() {
  return getEmailConfig().appUrl;
}

export const emailService = {
  sendEmail,

  sendVerificationOtp: async (email, otp) => {
    const appUrl = getAppUrl();
    return sendEmail({
      to: email,
      subject: EMAIL_SUBJECTS.OTP_GENERIC,
      template: EMAIL_TEMPLATES.OTP_GENERIC,
      data: {
        name: 'there',
        title: 'ShowMySkills Verification Code',
        message: 'Use the one-time verification code below to complete your verification:',
        otp,
        expiresInMinutes: 10,
        ctaUrl: appUrl,
        ctaLabel: 'Open ShowMySkills',
      },
    });
  },

  sendOfficialAdminOtp: async (officialEmail, otp, applicantEmail) => {
    const appUrl = getAppUrl();
    return sendEmail({
      to: officialEmail,
      subject: EMAIL_SUBJECTS.ADMIN_OFFICIAL_OTP,
      template: EMAIL_TEMPLATES.OTP_GENERIC,
      data: {
        name: 'Administrator',
        title: 'Admin Access Authorization Code',
        message: `An admin access application was initiated by ${applicantEmail}. Use this official authorization code:`,
        otp,
        expiresInMinutes: 10,
        ctaUrl: `${appUrl}/admin/dashboard`,
        ctaLabel: 'Open Admin Portal',
      },
    });
  },

  sendApplicationApprovedEmail: async (email, name) => {
    const appUrl = getAppUrl();
    return sendEmail({
      to: email,
      subject: EMAIL_SUBJECTS.ADMIN_APPLICATION_APPROVED,
      template: EMAIL_TEMPLATES.ADMIN_APPLICATION_APPROVED,
      data: {
        name: name || 'there',
        loginUrl: `${appUrl}/login?role=admin`,
      },
    });
  },

  sendInternshipApproved: async ({
    to,
    studentName,
    companyName,
    position,
    status = 'Approved',
    applicationId,
    idempotencyKey,
  }) => {
    const appUrl = getAppUrl();
    return sendEmail({
      to,
      subject: EMAIL_SUBJECTS.INTERNSHIP_APPROVED,
      template: EMAIL_TEMPLATES.INTERNSHIP_APPROVED,
      idempotencyKey:
        idempotencyKey ||
        (applicationId ? `internship-approved:${applicationId}` : null),
      data: {
        studentName: studentName || 'Student',
        companyName: companyName || 'Company',
        position: position || 'Internship',
        status,
        applicationUrl: `${appUrl}/student/applications`,
      },
    });
  },

  sendInternshipRejected: async ({
    to,
    studentName,
    companyName,
    position,
    status = 'Not Selected',
    rejectionReason = '',
    applicationId,
    idempotencyKey,
  }) => {
    const appUrl = getAppUrl();
    return sendEmail({
      to,
      subject: EMAIL_SUBJECTS.INTERNSHIP_REJECTED,
      template: EMAIL_TEMPLATES.INTERNSHIP_REJECTED,
      idempotencyKey:
        idempotencyKey ||
        (applicationId ? `internship-rejected:${applicationId}` : null),
      data: {
        studentName: studentName || 'Student',
        companyName: companyName || 'Company',
        position: position || 'Internship',
        status,
        rejectionReason: rejectionReason ? String(rejectionReason).trim() : '',
        internshipsUrl: `${appUrl}/student/internships`,
      },
    });
  },

  sendAccountDeletionOtp: async ({
    to,
    name,
    otp,
    expiresInMinutes = 10,
  }) => {
    const appUrl = getAppUrl();
    return sendEmail({
      to,
      subject: EMAIL_SUBJECTS.ACCOUNT_DELETION_OTP,
      template: EMAIL_TEMPLATES.ACCOUNT_DELETION_OTP,
      data: {
        name: name || 'there',
        otp,
        expiresInMinutes,
        settingsUrl: `${appUrl}/settings`,
      },
    });
  },

  sendEmailVerificationLink: async ({
    to,
    name,
    verificationUrl,
    otp = null,
    expiresInMinutes = 15,
  }) => {
    return sendEmail({
      to,
      subject: EMAIL_SUBJECTS.EMAIL_VERIFICATION,
      template: EMAIL_TEMPLATES.EMAIL_VERIFICATION,
      data: {
        name: name || 'there',
        verificationUrl,
        otp,
        expiresInMinutes,
        linkOrCodeLabel: verificationUrl && otp ? 'link and code' : verificationUrl ? 'link' : 'code',
      },
    });
  },

  sendForgotPasswordLink: async ({
    to,
    name,
    resetUrl,
    otp = null,
    expiresInMinutes = 15,
  }) => {
    return sendEmail({
      to,
      subject: EMAIL_SUBJECTS.FORGOT_PASSWORD,
      template: EMAIL_TEMPLATES.FORGOT_PASSWORD,
      data: {
        name: name || 'there',
        resetUrl,
        otp,
        expiresInMinutes,
      },
    });
  },

  sendStudentVerificationApproved: async ({
    to,
    studentName,
    requestId,
    idempotencyKey,
  }) => {
    const appUrl = getAppUrl();
    return sendEmail({
      to,
      subject: EMAIL_SUBJECTS.STUDENT_VERIFICATION_APPROVED,
      template: EMAIL_TEMPLATES.STUDENT_VERIFICATION_APPROVED,
      idempotencyKey:
        idempotencyKey ||
        (requestId ? `student-verification-approved:${requestId}` : null),
      data: {
        studentName: studentName || 'Student',
        status: 'Verified',
        dashboardUrl: `${appUrl}/student/internships`,
      },
    });
  },

  sendStudentVerificationRejected: async ({
    to,
    studentName,
    rejectionReason = '',
    requestId,
    idempotencyKey,
  }) => {
    const appUrl = getAppUrl();
    return sendEmail({
      to,
      subject: EMAIL_SUBJECTS.STUDENT_VERIFICATION_REJECTED,
      template: EMAIL_TEMPLATES.STUDENT_VERIFICATION_REJECTED,
      idempotencyKey:
        idempotencyKey ||
        (requestId ? `student-verification-rejected:${requestId}` : null),
      data: {
        studentName: studentName || 'Student',
        status: 'Not Approved',
        rejectionReason: rejectionReason ? String(rejectionReason).trim() : '',
        verificationUrl: `${appUrl}/settings`,
      },
    });
  },

  sendRoleAssigned: async ({
    to,
    name,
    assignedRole,
    dashboardUrl,
    idempotencyKey,
  }) => {
    const appUrl = getAppUrl();
    const meta = ROLE_METADATA[assignedRole] || {};
    return sendEmail({
      to,
      subject: EMAIL_SUBJECTS.ROLE_ASSIGNED,
      template: EMAIL_TEMPLATES.ROLE_ASSIGNED,
      idempotencyKey,
      data: {
        name: name || 'there',
        assignedRole,
        roleDescription: meta.description || `You have been granted the ${assignedRole} role on ShowMySkills.`,
        roleBenefits: meta.benefits || '',
        dashboardUrl: dashboardUrl || `${appUrl}/student/internships`,
      },
    });
  },

  sendRoleChanged: async ({
    to,
    name,
    previousRole,
    newRole,
    dashboardUrl,
    idempotencyKey,
  }) => {
    const appUrl = getAppUrl();
    const meta = ROLE_METADATA[newRole] || {};
    return sendEmail({
      to,
      subject: EMAIL_SUBJECTS.ROLE_CHANGED,
      template: EMAIL_TEMPLATES.ROLE_CHANGED,
      idempotencyKey,
      data: {
        name: name || 'there',
        previousRole,
        newRole,
        roleDescription: meta.description || '',
        roleBenefits: meta.benefits || '',
        dashboardUrl: dashboardUrl || `${appUrl}/student/internships`,
      },
    });
  },

  sendSupportInquiryEmail: async ({
    ticketId,
    name,
    email,
    category,
    subject,
    message,
  }) => {
    const appUrl = getAppUrl();
    const supportRecipient = process.env.SUPPORT_EMAIL || EMAIL_BRAND.SUPPORT_EMAIL;
    const cleanCategory = category || 'General Inquiry';
    const cleanSubject = String(subject || '').trim() || 'Support Inquiry';
    return sendEmail({
      to: supportRecipient,
      replyTo: email || null,
      subject: `[Support] ${cleanCategory}: ${cleanSubject}`,
      template: EMAIL_TEMPLATES.SUPPORT_INQUIRY,
      idempotencyKey: ticketId ? `support-inquiry:${ticketId}` : null,
      data: {
        ticketId: ticketId ? String(ticketId) : 'N/A',
        name: name || 'User',
        email: email || '',
        category: cleanCategory,
        subject: cleanSubject,
        message: message || '',
        ticketsUrl: `${appUrl}/admin/tickets`,
      },
    });
  },
};

export default emailService;
