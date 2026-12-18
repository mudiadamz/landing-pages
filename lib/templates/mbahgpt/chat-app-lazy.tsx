"use client";

import dynamic from "next/dynamic";

/**
 * ChatApp, in a chunk of its own.
 *
 * app/layout.tsx reads the template registry, which imports every template, so
 * the bundler put every template's client components into the files EVERY page
 * loads: a linkbio or pustaka visitor downloaded the whole chat app and the
 * Supabase browser client its uploads use. Splitting on the server side
 * (next/dynamic in the registry) does not change that under Turbopack; a
 * client-side dynamic import does. Still rendered on the server (ssr is the
 * default), so the chat page's first HTML is unchanged; its code now loads only
 * where the chat actually renders.
 */
export const ChatApp = dynamic(() => import("./chat-app").then((m) => m.ChatApp));
