import { redirect } from "next/navigation";

export default function CarouselRedirect() {
  redirect("/create/ugc?tab=carousel");
}
