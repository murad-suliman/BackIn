import Link from "next/link";
import { Screen } from "@/components/ui";
import { t } from "@/messages/en";

export default function NotFound() {
  return (
    <Screen plain>
      <h1 className="text-2xl font-bold">{t.notFound.title}</h1>
      <Link href="/go" className="btn">
        {t.notFound.home}
      </Link>
    </Screen>
  );
}
