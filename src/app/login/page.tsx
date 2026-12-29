import Link from "next/link";
import { SignInForm } from "@/components/forms";
import { Screen } from "@/components/ui";
import { t } from "@/messages/en";

export default function Login() {
  return (
    <Screen plain>
      <h1 className="text-2xl font-bold">{t.login.title}</h1>
      <SignInForm />
      <Link href="/signup" className="btn-link">
        {t.login.create}
      </Link>
    </Screen>
  );
}
