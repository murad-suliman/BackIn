import { Screen } from "@/components/ui";
import { t } from "@/messages/en";

export default function Agreement() {
  return (
    <Screen plain>
      <h1 className="text-2xl font-bold">{t.agreement.title}</h1>
      <p className="rounded-xl bg-[#fff1c9] px-4 py-3 text-[15px]">{t.agreement.draft}</p>
      <p className="text-sm text-muted">{t.agreement.shown}</p>
      {t.agreement.parts.map(([title, text]) => (
        <section key={title}>
          <h2 className="font-semibold">{title}</h2>
          <p>{text}</p>
        </section>
      ))}
    </Screen>
  );
}
