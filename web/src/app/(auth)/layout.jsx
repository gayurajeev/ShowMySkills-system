import Link from "next/link";

export default function AuthLayout({ children }) {
  return (
    <div className="auth-wrapper bg-[#4B9C93] min-h-dvh w-full flex flex-col p-4 sm:p-5 lg:px-8 lg:py-4 font-sans overflow-x-hidden">
      <div className="w-full max-w-[1240px] mx-auto mb-3 lg:mb-1">
        <Link href="/" className="inline-flex items-center gap-2.5 group">
          <img
            src="/logo.png"
            alt="ShowMySkills Logo"
            className="w-9 sm:w-10 h-auto object-contain"
          />
          <span className="text-white font-bold text-lg sm:text-xl tracking-tight">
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
