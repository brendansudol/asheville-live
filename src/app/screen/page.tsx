import { Suspense } from "react";
import Screen from "./Screen";

export default function Page() {
  return (
    <Suspense>
      <Screen />
    </Suspense>
  );
}
