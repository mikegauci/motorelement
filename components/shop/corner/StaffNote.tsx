export function StaffNote({ children }: { children: string }) {
  return (
    <p className="mb-8 border border-ignition/50 bg-ignition/10 px-4 py-3 text-sm text-white" role="note">
      <strong>Staff only.</strong> {children}
    </p>
  );
}
