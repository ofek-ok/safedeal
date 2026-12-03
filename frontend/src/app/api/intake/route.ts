import { NextResponse } from "next/server";

export const maxDuration = 30;

const MAX_BYTES = 4 * 1024 * 1024; // Safe ceiling under Vercel's 4.5MB Serverless payload limit

export async function POST(request: Request) {
  try {
    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (contentLength > MAX_BYTES + 256_000) {
      return NextResponse.json(
        { error: "הקובץ המצורף גדול מדי (מעל 4MB). ניתן להקטין את הקובץ או לשלוח את הבקשה ללא קובץ והאנליסט יפיק את הנסח עבורכם." },
        { status: 413 }
      );
    }

    const staffApiUrl = (process.env.NEXT_PUBLIC_SAFEDEAL_STAFF_API_URL ?? "https://safedeal-staff.vercel.app").replace(/\/+$/, "");
    const incomingForm = await request.formData();
    const outgoingForm = new FormData();

    for (const [key, value] of incomingForm.entries()) {
      if (value instanceof File) {
        if (value.size > MAX_BYTES) {
          return NextResponse.json(
            { error: "הקובץ המצורף גדול מ-4MB. אנא הקטינו אותו או שלחו ללא קובץ." },
            { status: 413 }
          );
        }
        outgoingForm.append(key, value, value.name);
      } else {
        outgoingForm.append(key, value);
      }
    }

    const forwardedFor = request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip") || "";
    const headers: Record<string, string> = {
      Origin: "https://safedeal-coral.vercel.app",
    };
    if (forwardedFor) headers["x-forwarded-for"] = forwardedFor;

    const upstream = await fetch(`${staffApiUrl}/api/intake`, {
      method: "POST",
      headers,
      body: outgoingForm,
      signal: AbortSignal.timeout(25_000),
    });

    const data = await upstream.json().catch(() => null) as Record<string, unknown> | null;
    if (!data) {
      return NextResponse.json(
        { error: `שגיאת שרת (${upstream.status}). נסו לשלוח שוב או ללא קובץ מצורף.` },
        { status: upstream.status >= 400 ? upstream.status : 502 }
      );
    }
    return NextResponse.json(data, { status: upstream.status });
  } catch (error) {
    console.error("Frontend /api/intake proxy error:", error);
    return NextResponse.json(
      { error: "לא הצלחנו להעביר את הבקשה לשרת כרגע. הפרטים נשארו בטופס — נסו שוב בעוד רגע." },
      { status: 502 }
    );
  }
}
