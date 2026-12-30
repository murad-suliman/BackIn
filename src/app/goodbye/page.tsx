import { Screen } from "@/components/ui";
import { t } from "@/messages/en";

export default function Goodbye() {
  return (
    <Screen plain>
      <h1 className="text-2xl font-bold">{t.card.goneTitle}</h1>
      <p>{t.card.gone}</p>
    </Screen>
  );
}
