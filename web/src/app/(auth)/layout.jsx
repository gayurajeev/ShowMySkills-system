import Link from "next/link";

export default function AuthLayout({ children }) {
  return (
    <div className="auth-wrapper bg-[#4B9C93] min-h-screen w-full flex flex-col p-4 sm:p-6 lg:p-8 font-sans overflow-x-hidden">
      <div className="w-full max-w-[1240px] mx-auto mb-4 lg:mb-2">
        <Link href="/" className="inline-flex items-center gap-3 group">
          <img
            src="/logo.png"
            alt="ShowMySkills Logo"
            className="w-10 sm:w-12 h-auto object-contain"
          />
          <span className="text-white font-bold text-xl sm:text-2xl tracking-tight">
            ShowMySkills
          </span>
        </Link>
      </div>
      <div className="flex-1 flex items-center justify-center w-full">
        {children}
      </div>
    </div>
  );
}
