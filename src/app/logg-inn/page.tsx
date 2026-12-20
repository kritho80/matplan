import { Suspense } from "react";
import Link from "next/link";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-6 py-12">
      <div className="mb-8 text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-600 text-3xl">🍽️</div>
        <h1 className="text-2xl font-bold">Matplan</h1>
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
