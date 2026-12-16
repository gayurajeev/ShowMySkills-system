import { notFound, redirect } from 'next/navigation';

const VALID_SIGNUP_ROLES = ['student', 'company', 'college', 'admin'];

export function generateStaticParams() {
  return VALID_SIGNUP_ROLES.map((role) => ({ role }));
}

export default async function Page({ params }) {
  const { role } = await params; // Next.js params unwrapping

  if (!VALID_SIGNUP_ROLES.includes(role)) {
    notFound(); // Triggers 404 if someone types an invalid role in the URL
  }

  redirect(`/signup?role=${role}`);
}