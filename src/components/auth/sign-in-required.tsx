export function SignInRequired() {
  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="text-xl font-semibold">Sign in to continue</h1>
      <p className="text-sm text-muted-foreground">
        Your health records are private to your account. No sign-in method is configured for this environment yet, so nothing can be shown.
      </p>
    </main>
  );
}
