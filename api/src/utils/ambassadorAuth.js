import User from '../models/User.js';

export async function isVerifiedCampusAmbassador(reqUser) {
  if (!reqUser?.id || reqUser.role !== 'student') return false;
  const user = await User.findById(reqUser.id)
    .select('role roleTag ambassadorStatus')
    .lean();
  if (!user || user.role !== 'student') return false;
  return user.ambassadorStatus === 'approved' || user.roleTag === 'Ambassador';
}

export async function canManageLaunchpad(reqUser) {
  if (!reqUser?.id) return false;
  if (reqUser.role === 'admin') return true;
  return isVerifiedCampusAmbassador(reqUser);
}
