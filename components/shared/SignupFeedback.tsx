export function SignupFeedback({
  website,
  setWebsite,
  error,
  errorId,
  compact = false,
}: {
  website: string;
  setWebsite: (value: string) => void;
  error: string | null;
  errorId?: string;
  compact?: boolean;
}) {
  return (
    <>
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        value={website}
        onChange={(event) => setWebsite(event.target.value)}
        className="hidden"
        aria-hidden="true"
      />
      {error && (
        <p id={errorId} role="alert" className={compact ? "mt-2 text-sm text-ignition" : "mt-3 text-sm text-redline"}>
          {error}
        </p>
      )}
    </>
  );
}
