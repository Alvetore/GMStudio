package com.rpg.soundscape;

import java.util.Locale;

/**
 * MIME type for the system file picker, derived from the accept list of the
 * page's {@code <input type="file">}. Entries are either MIME types
 * ("audio/*") or extensions (".json"); an extension must become its MIME
 * type, or the picker filters out the very files the page asks for.
 */
final class PickerTypes {
    private PickerTypes() {
    }

    static String mimeType(String[] acceptTypes) {
        if (acceptTypes != null) {
            for (String entry : acceptTypes) {
                if (entry == null) {
                    continue;
                }
                String value = entry.trim().toLowerCase(Locale.US);
                if (value.startsWith(".")) {
                    value = extensionMimeType(value.substring(1));
                }
                if (value.contains("/")) {
                    return value;
                }
            }
        }
        return "*/*";
    }

    static boolean isAudio(String mimeType) {
        return mimeType.startsWith("audio/");
    }

    private static String extensionMimeType(String extension) {
        switch (extension) {
            case "json":
                return "application/json";
            case "txt":
                return "text/plain";
            case "csv":
                return "text/csv";
            case "pdf":
                return "application/pdf";
            case "mp3":
                return "audio/mpeg";
            case "wav":
                return "audio/wav";
            case "ogg":
            case "opus":
                return "audio/ogg";
            case "flac":
                return "audio/flac";
            case "m4a":
                return "audio/mp4";
            default:
                // Unknown extension: let the rest of the accept list decide.
                return "";
        }
    }
}
