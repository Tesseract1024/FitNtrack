/**
 * Invitation links are no longer used: the coach creates each client's login
 * (username + username)(713)(). Old links still land here, so explain what to do.
 */
export default function AcceptInvitePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <p className="mb-8 text-[1.4rem] font-bold" style={{ fontStretch: '75%' }}>Fit N Track</p>
      <h1 className="page-title mb-2">Invitation links are no longer used</h1>
      <p className="muted">
        Your coach now sets up your login for you. Ask them for your username and password, then sign in from the Fit N Track app.
        You can change both from your profile after signing in.
      </p>
    </main>
  );
}
