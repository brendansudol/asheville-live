import type { Metadata } from "next";
import Dashboard from "@/components/Dashboard";
export const metadata: Metadata = {
  title: "Asheville Live · Traffic",
  description: "A quick view of the traffic cameras in this directory.",
};
export default function Traffic() {
  return <Dashboard traffic />;
}
