export function LoginOrDivider() {
  return (
    <div className="flex w-full items-center gap-3">
      <div className="h-px flex-1 bg-border" />
      <span className="text-[15px] font-normal text-muted-foreground">or</span>
      <div className="h-px flex-1 bg-border" />
    </div>
  );
}
