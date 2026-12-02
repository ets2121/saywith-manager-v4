import { NextRequest, NextResponse } from "next/server";
import { getAdminAuth, isFirebaseAdminConfigured } from "@/lib/firebaseAdmin";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const { pin } = await req.json();
    const correctPin = process.env.PIN_CODE || process.env.NEXT_PUBLIC_PIN_CODE || "2121";

    if (!pin) {
      return NextResponse.json({ error: "PIN is required" }, { status: 400 });
    }

    if (String(pin).trim() !== String(correctPin).trim()) {
      return NextResponse.json({ success: false, error: "Incorrect PIN" }, { status: 401 });
    }

    if (!isFirebaseAdminConfigured()) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Firebase Admin service account is not configured in .env yet (FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY).",
        },
        { status: 503 }
      );
    }

    const customToken = await getAdminAuth().createCustomToken("saywith-admin", {
      admin: true,
    });

    return NextResponse.json({
      success: true,
      customToken,
      message: "PIN verified",
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: "Verification failed", details: error?.message || "Unknown server error" },
      { status: 500 }
    );
  }
}

