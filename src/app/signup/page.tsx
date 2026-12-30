import Link from "next/link";
import { SignUpForm } from "@/components/forms";
import { Screen } from "@/components/ui";
import { t } from "@/messages/en";

export default function SignUp() {
  return (
    <Screen plain>
      <p className="text-sm text-muted">{t.steps.of(1)}</p>
      <h1 className="text-2xl font-bold">{t.signup.title}</h1>
      <p>{t.signup.lead}</p>
      <SignUpForm />
      <Link href="/login" className="btn-link">
        {t.signup.have}
      </Link>
    </Screen>
  );
}
