import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHead } from "@/components/DashHead";
import { Spot } from "@/components/Spot";
import { currentUser } from "@/lib/session";
import { SIGNUP } from "./roles";

/** Pick the kind of account first; each kind has its own sign-up page. */
export default async function SignUp() {
  if (await currentUser()) redirect("/");
  return (
    <div className="login">
      <PageHead title="How will you use Potted?" lede="Pick one. You can't switch an account between types later." />
      <ul className="choice-list">
        {SIGNUP.map((r) => (
          <li key={r.path}>
            <Link href={`/signup/${r.path}`} className="choice choice-art">
              <Spot name={r.art} size={64} />
              <span className="choice-name">{r.label}</span>
              <span className="choice-what">
                <span>{r.blurb}</span>
                <span className="choice-note">{r.detail}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="muted small choice-foot">
        Already have an account? <Link href="/login">Log in</Link>
      </p>
    </div>
  );
}
