import { FlickSubmit } from "@/components/flick/FlickSubmit";

export default async function FlickSubmitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <FlickSubmit gameId={id} />;
}
