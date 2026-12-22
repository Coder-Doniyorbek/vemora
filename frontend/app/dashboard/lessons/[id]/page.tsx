"use client";

import { useParams } from "next/navigation";
import { LessonDetail } from "@/features/lessons/lesson-pages";

export default function Page() {
  const { id } = useParams<{ id: string }>();
  return <LessonDetail id={id} />;
}
