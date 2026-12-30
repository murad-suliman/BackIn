import { ShopColors } from "@/components/shop-colors";
import { joinPage } from "@/lib/customer";

export default async function Layout({ params, children }: LayoutProps<"/s/[code]">) {
  return <ShopColors color={(await joinPage((await params).code))?.color}>{children}</ShopColors>;
}
