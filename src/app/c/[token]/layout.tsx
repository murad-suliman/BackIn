import { ShopColors } from "@/components/shop-colors";
import { cardPage } from "@/lib/customer";

export default async function Layout({ params, children }: LayoutProps<"/c/[token]">) {
  return <ShopColors color={(await cardPage((await params).token))?.color}>{children}</ShopColors>;
}
