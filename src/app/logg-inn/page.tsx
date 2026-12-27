import { AppIcon } from "@/components/app-icon";
import { Suspense } from "react";
import Link from "next/link";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-6 py-12">
      <div className="mb-8 text-center">
        <div className="mx-auto mb-5 w-fit overflow-hidden rounded-[1.375rem]" aria-hidden>
          <AppIcon size={88} />
        </div>
        <h1 className="text-[2.125rem] leading-[1.2] font-bold tracking-[-0.022em]">Matplan</h1>
        <p className="mt-1 text-stone-500">Middagsplan og handleliste for hele familien</p>
      </div>
      <Suspense>
        <LoginForm />
      </Suspense>
      <p className="mt-8 text-center text-xs text-stone-400">
        <Link href="/personvern" className="underline">
          Personvern
        </Link>
      </p>
    </main>
  );
}
