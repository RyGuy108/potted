import { NotFoundPage } from "@/components/Oops";

export const metadata = { title: "Not found · Potted", robots: { index: false } };

/** Addresses outside the site's pages (the masthead lives in the (site) layout). */
export default function NotFound() {
  return (
    <main>
      <NotFoundPage />
    </main>
  );
}
