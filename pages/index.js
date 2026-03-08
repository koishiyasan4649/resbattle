import dynamic from "next/dynamic";

// SSR無効化（localStorageを使うため）
const ResBattle = dynamic(() => import("../components/ResBattle"), { ssr: false });

export default function Home() {
  return <ResBattle />;
}
