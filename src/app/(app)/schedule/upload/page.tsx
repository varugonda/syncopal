import { redirect } from "next/navigation";
import { OcrUploadClient } from "@/components/OcrUploadClient";
import { auth } from "@/lib/auth";
import { getShiftTypes } from "@/lib/data";

export default async function UploadPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const shiftTypes = await getShiftTypes(session.user.id);
  return <OcrUploadClient shiftTypes={shiftTypes} userId={session.user.id} />;
}
