/**
 * The overlay is an OBS browser source over live gameplay, so its page has no
 * background. The rule is printed with the page rather than chosen with
 * :has(), which older OBS browser sources don't support.
 */
export default function OverlayLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <style>{"body{background:transparent}"}</style>
      {children}
    </>
  );
}
