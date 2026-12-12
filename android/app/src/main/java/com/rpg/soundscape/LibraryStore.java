package com.rpg.soundscape;

import android.content.Context;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Date;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Offline library storage for the Android app. Mirrors the metadata shape of
 * the desktop backend so the same React UI can run against it.
 */
public class LibraryStore {
    private static final String TAG = "LibraryStore";
    private static final Set<String> AUDIO_EXTENSIONS = new HashSet<>(Arrays.asList(
            ".mp3", ".wav", ".ogg", ".flac", ".m4a", ".webm", ".aac", ".opus"));
    static final long MAX_IMPORT_BYTES = 8L * 1024 * 1024 * 1024;
    private static final int MAX_METADATA_BYTES = 16 * 1024 * 1024;

    private final File audioDir;
    private final File libraryFile;
    private final File presetsFile;
    private static final Object lock = new Object();
    private final File root;

    public LibraryStore(Context context) throws IOException {
        root = new File(context.getFilesDir(), "local");
        audioDir = new File(root, "audio_library");
        File dataDir = new File(root, "data");
        libraryFile = new File(dataDir, "library.json");
        presetsFile = new File(dataDir, "presets.json");
        synchronized (lock) {
            if ((!audioDir.isDirectory() && !audioDir.mkdirs())
                    || (!dataDir.isDirectory() && !dataDir.mkdirs())) {
                throw new IOException("Не удалось создать каталог библиотеки");
            }
            LibraryTransaction.recover(root);
        }
    }

    public File getAudioDir() {
        return audioDir;
    }

    public JSONArray getTracks() throws IOException {
        synchronized (lock) {
            return readArray(libraryFile);
        }
    }

    public JSONArray getPresets() throws IOException {
        synchronized (lock) {
            return readArray(presetsFile);
        }
    }

    public File getAudioFile(String filename) {
        if (filename == null) {
            return null;
        }
        String base = new File(filename).getName();
        if (!base.equals(filename) || filename.contains("/") || filename.contains("\\")) {
            return null;
        }
        if (!AUDIO_EXTENSIONS.contains(extension(filename))) {
            return null;
        }
        try {
            File file = new File(audioDir, filename);
            if (!file.getCanonicalFile().getParentFile().equals(audioDir.getCanonicalFile())) {
                return null;
            }
            return file;
        } catch (IOException e) {
            return null;
        }
    }

    public JSONObject getTrack(String id) throws IOException {
        synchronized (lock) {
            JSONArray tracks = readArray(libraryFile);
            for (int i = 0; i < tracks.length(); i++) {
                JSONObject track = tracks.optJSONObject(i);
                if (track != null && id.equals(track.optString("id"))) {
                    return track;
                }
            }
            return null;
        }
    }

    public JSONObject addUpload(File tempFile, String originalName, String category, String tags) throws IOException {
        String safeOriginal = new File(originalName == null ? "upload.mp3" : originalName).getName();
        String suffix = extension(safeOriginal);
        if (!AUDIO_EXTENSIONS.contains(suffix)) {
            throw new IOException("Неподдерживаемый аудиоформат");
        }
        String id = UUID.randomUUID().toString();
        File destination = new File(audioDir, id + suffix);
        copyFile(tempFile, destination);

        JSONObject track = new JSONObject();
        try {
            track.put("id", id);
            track.put("title", titleFromFilename(safeOriginal));
            track.put("filename", destination.getName());
            track.put("duration", 0);
            track.put("category", category == null || category.isEmpty() ? "Local" : category);
            track.put("tags", splitTags(tags));
            track.put("source", "upload");
            track.put("filesize", destination.length());
            track.put("date_added", nowIso());
        } catch (Exception e) {
            destination.delete();
            throw new IOException("Не удалось создать метаданные трека", e);
        }

        synchronized (lock) {
            try {
                JSONArray tracks = readArray(libraryFile);
                tracks.put(track);
                writeArray(libraryFile, tracks);
            } catch (IOException e) {
                destination.delete();
                throw e;
            }
        }
        return track;
    }

    public boolean updateTrack(String id, JSONObject patch) throws IOException {
        synchronized (lock) {
            JSONArray tracks = readArray(libraryFile);
            for (int i = 0; i < tracks.length(); i++) {
                JSONObject track = tracks.optJSONObject(i);
                if (track == null || !id.equals(track.optString("id"))) {
                    continue;
                }
                try {
                    if (patch.has("title")) {
                        track.put("title", patch.optString("title", track.optString("title")));
                    }
                    if (patch.has("category")) {
                        track.put("category", patch.optString("category", track.optString("category")));
                    }
                    if (patch.has("tags")) {
                        track.put("tags", patch.optJSONArray("tags") != null
                                ? patch.optJSONArray("tags")
                                : new JSONArray());
                    }
                } catch (Exception e) {
                    Log.w(TAG, "Could not update track", e);
                    return false;
                }
                writeArray(libraryFile, tracks);
                return true;
            }
            return false;
        }
    }

    public boolean deleteTrack(String id) throws IOException {
        synchronized (lock) {
            JSONArray tracks = readArray(libraryFile);
            JSONArray kept = new JSONArray();
            String filename = null;
            for (int i = 0; i < tracks.length(); i++) {
                JSONObject track = tracks.optJSONObject(i);
                if (track == null) {
                    continue;
                }
                if (id.equals(track.optString("id"))) {
                    filename = track.optString("filename", null);
                } else {
                    kept.put(track);
                }
            }
            if (filename == null) {
                return false;
            }
            File file = getAudioFile(filename);
            writeArray(libraryFile, kept);
            if (file != null && file.isFile() && !file.delete()) {
                writeArray(libraryFile, tracks);
                throw new IOException("Не удалось удалить аудиофайл");
            }
            return true;
        }
    }

    private static void validatePreset(JSONObject preset) {
        JSONArray slots = preset.optJSONArray("slots");
        if (!(preset.opt("name") instanceof String) || preset.optString("name").trim().isEmpty()
                || slots == null || !stringsOnly(preset, "id", "description", "category", "icon")) {
            throw new IllegalArgumentException("Некорректный пресет");
        }
        for (int i = 0; i < slots.length(); i++) {
            JSONObject slot = slots.optJSONObject(i);
            if (slot == null || !(slot.opt("slotIndex") instanceof Number)
                    || !inRange(slot, "slotIndex", 0, 15)
                    || slot.optDouble("slotIndex") != slot.optInt("slotIndex")
                    || !stringsOnly(slot, "trackId", "title", "filename")
                    || !inRange(slot, "volume", 0, 1)
                    || !inRange(slot, "pan", -1, 1)
                    || !inRange(slot, "playbackRate", 0.25, 4)
                    || (slot.has("active") && !(slot.opt("active") instanceof Boolean))
                    || (slot.has("loop") && !(slot.opt("loop") instanceof Boolean))) {
                throw new IllegalArgumentException("Некорректный канал пресета");
            }
        }
    }

    private static boolean stringsOnly(JSONObject object, String... keys) {
        for (String key : keys) {
            if (!object.isNull(key) && !(object.opt(key) instanceof String)) return false;
        }
        return true;
    }

    private static boolean inRange(JSONObject object, String key, double min, double max) {
        return !object.has(key) || (object.opt(key) instanceof Number
                && object.optDouble(key) >= min && object.optDouble(key) <= max);
    }

    private static void mergePreset(JSONArray presets, JSONObject preset) throws IOException {
        validatePreset(preset);
        try {
            String id = preset.isNull("id") ? "" : preset.optString("id");
            if (id.isEmpty()) {
                id = "preset-" + UUID.randomUUID().toString().substring(0, 8);
                preset.put("id", id);
            }
            for (int i = 0; i < presets.length(); i++) {
                JSONObject item = presets.optJSONObject(i);
                if (item != null && id.equals(item.optString("id"))) {
                    presets.put(i, preset);
                    return;
                }
            }
            presets.put(preset);
        } catch (org.json.JSONException e) {
            throw new IOException("Не удалось обновить пресет", e);
        }
    }

    public JSONObject savePreset(JSONObject preset) throws IOException {
        synchronized (lock) {
            JSONArray presets = readArray(presetsFile);
            mergePreset(presets, preset);
            writeArray(presetsFile, presets);
            return preset;
        }
    }

    public boolean deletePreset(String id) throws IOException {
        synchronized (lock) {
            JSONArray presets = readArray(presetsFile);
            JSONArray kept = new JSONArray();
            boolean removed = false;
            for (int i = 0; i < presets.length(); i++) {
                JSONObject item = presets.optJSONObject(i);
                if (item != null && id.equals(item.optString("id"))) {
                    removed = true;
                } else {
                    kept.put(presets.opt(i));
                }
            }
            writeArray(presetsFile, kept);
            return removed;
        }
    }

    /** Unpack and validate everything before publishing any replacements. */
    public ImportResult importZip(InputStream input) throws IOException {
        synchronized (lock) {
            try (LibraryTransaction tx = new LibraryTransaction(root)) {
                JSONObject manifest = null;
                JSONArray tracks = null;
                JSONArray presets = null;
                Set<String> audio = new HashSet<>();
                long remaining = MAX_IMPORT_BYTES;
                try (ZipInputStream zip = new ZipInputStream(new BufferedInputStream(input))) {
                    ZipEntry entry;
                    while ((entry = zip.getNextEntry()) != null) {
                        String name = entry.getName();
                        if (entry.isDirectory()) continue;
                        if ("manifest.json".equals(name) && manifest == null) {
                            manifest = new JSONObject(readText(zip));
                        } else if ("library.json".equals(name) && tracks == null) {
                            tracks = new JSONArray(readText(zip));
                        } else if ("presets.json".equals(name) && presets == null) {
                            presets = new JSONArray(readText(zip));
                        } else if (name.startsWith("audio/")) {
                            String filename = name.substring("audio/".length());
                            File destination = getAudioFile(filename);
                            if (destination == null || !audio.add(filename)) {
                                throw new IOException("Некорректное или повторное имя аудиофайла");
                            }
                            long copied = copyStream(zip, tx.stage(destination), remaining);
                            if (copied == 0) throw new IOException("Пустой аудиофайл");
                            remaining -= copied;
                        } else {
                            throw new IOException("Неожиданная запись в архиве библиотеки");
                        }
                    }
                }
                if (manifest == null || !"rpg-soundscape-library".equals(manifest.optString("format"))
                        || manifest.optInt("version") != 1 || tracks == null || presets == null
                        || manifest.optInt("tracks", -1) != tracks.length()
                        || manifest.optInt("presets", presets.length()) != presets.length()
                        || audio.size() != tracks.length()) {
                    throw new IOException("Некорректный или неполный архив библиотеки");
                }

                JSONArray library = readArray(libraryFile);
                Set<String> ids = new HashSet<>();
                for (int i = 0; i < tracks.length(); i++) {
                    JSONObject track = tracks.getJSONObject(i);
                    String filename = track.getString("filename");
                    if (!audio.remove(filename) || !stringsOnly(track, "id", "title", "category", "source", "date_added")
                            || !inRange(track, "duration", 0, Double.MAX_VALUE)
                            || (!track.isNull("id") && !ids.add(track.optString("id")))
                            || !mergeTrack(library, track, tx.stage(getAudioFile(filename)))) {
                        throw new IOException("Ошибка проверки трека " + filename);
                    }
                }
                JSONArray existingPresets = readArray(presetsFile);
                for (int i = 0; i < presets.length(); i++) {
                    mergePreset(existingPresets, presets.getJSONObject(i));
                }
                writeArray(tx.stage(libraryFile), library);
                writeArray(tx.stage(presetsFile), existingPresets);
                tx.commit();
                return new ImportResult(tracks.length(), presets.length(), tracks.length());
            } catch (org.json.JSONException | IllegalArgumentException e) {
                throw new IOException("Повреждённый файл библиотеки", e);
            }
        }
    }

    private boolean mergeTrack(JSONArray library, JSONObject imported, File audio) {
        try {
            String filename = imported.optString("filename", "");
            if (filename.isEmpty() || !audio.isFile()
                    || !inRange(imported, "filesize", audio.length(), audio.length())) {
                return false;
            }
            String id = imported.isNull("id") ? "" : imported.optString("id");
            if (id.isEmpty()) {
                id = UUID.randomUUID().toString();
                imported.put("id", id);
            }
            if (imported.isNull("title") || imported.optString("title").isEmpty()) {
                imported.put("title", titleFromFilename(filename));
            }
            if (imported.isNull("category")) {
                imported.put("category", "General");
            }
            if (!imported.has("tags") || imported.optJSONArray("tags") == null) {
                imported.put("tags", new JSONArray());
            }
            JSONArray tags = imported.getJSONArray("tags");
            for (int i = 0; i < tags.length(); i++) {
                if (!(tags.opt(i) instanceof String)) return false;
            }
            if (imported.isNull("source")) {
                imported.put("source", "local");
            }
            imported.put("filename", filename);
            imported.put("filesize", audio.length());
            if (!imported.has("duration")) {
                imported.put("duration", 0);
            }
            if (imported.isNull("date_added")) {
                imported.put("date_added", nowIso());
            }

            int existing = -1;
            for (int i = 0; i < library.length(); i++) {
                JSONObject item = library.optJSONObject(i);
                if (item == null) {
                    continue;
                }
                if (id.equals(item.optString("id")) || filename.equals(item.optString("filename"))) {
                    if (existing >= 0) return false;
                    existing = i;
                }
            }
            if (existing >= 0) {
                library.put(existing, imported);
            } else {
                library.put(imported);
            }
            return true;
        } catch (Exception e) {
            Log.w(TAG, "Skipping malformed track", e);
            return false;
        }
    }

    private static JSONArray readArray(File file) throws IOException {
        if (!file.exists()) return new JSONArray();
        try {
            return new JSONArray(readText(file));
        } catch (org.json.JSONException e) {
            throw new IOException("Повреждён файл " + file.getName(), e);
        }
    }

    private static void writeArray(File file, JSONArray array) throws IOException {
        File temp = new File(file.getParentFile(), file.getName() + ".tmp");
        try {
            byte[] bytes = array.toString(2).getBytes(StandardCharsets.UTF_8);
            if (bytes.length > MAX_METADATA_BYTES) throw new IOException("Слишком большой файл метаданных");
            try (FileOutputStream out = new FileOutputStream(temp)) {
                out.write(bytes);
                out.getFD().sync();
            }
            LibraryTransaction.move(temp, file);
        } catch (org.json.JSONException e) {
            throw new IOException("Не удалось записать " + file.getName(), e);
        } finally {
            if (temp.isFile() && !temp.delete()) Log.w(TAG, "Cannot remove " + temp.getName());
        }
    }

    private static String readText(File file) throws IOException {
        try (InputStream input = new FileInputStream(file)) {
            return readText(input);
        }
    }

    private static String readText(InputStream input) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[32 * 1024];
        int read;
        while ((read = input.read(buffer)) != -1) {
            if (out.size() + read > MAX_METADATA_BYTES) throw new IOException("Слишком большой файл метаданных");
            out.write(buffer, 0, read);
        }
        return out.toString("UTF-8");
    }

    private static void copyFile(File source, File destination) throws IOException {
        try (InputStream input = new FileInputStream(source);
             FileOutputStream output = new FileOutputStream(destination)) {
            byte[] buffer = new byte[64 * 1024];
            int read;
            while ((read = input.read(buffer)) != -1) {
                output.write(buffer, 0, read);
            }
        } catch (IOException e) {
            //noinspection ResultOfMethodCallIgnored
            destination.delete();
            throw e;
        }
    }

    private static long copyStream(InputStream input, File destination, long limit) throws IOException {
        long total = 0;
        try (FileOutputStream output = new FileOutputStream(destination)) {
            byte[] buffer = new byte[64 * 1024];
            int read;
            while ((read = input.read(buffer)) != -1) {
                if (Thread.currentThread().isInterrupted()) throw new IOException("Перенос отменён");
                total += read;
                if (total > limit) {
                    throw new IOException("Библиотека слишком большая для переноса");
                }
                output.write(buffer, 0, read);
            }
        } catch (IOException e) {
            //noinspection ResultOfMethodCallIgnored
            destination.delete();
            throw e;
        }
        return total;
    }

    private static JSONArray splitTags(String tags) {
        JSONArray result = new JSONArray();
        if (tags == null) {
            return result;
        }
        for (String tag : tags.split(",")) {
            String clean = tag.trim();
            if (!clean.isEmpty()) {
                result.put(clean);
            }
        }
        return result;
    }

    private static String extension(String filename) {
        int dot = filename.lastIndexOf('.');
        return dot >= 0 ? filename.substring(dot).toLowerCase(Locale.US) : "";
    }

    private static String titleFromFilename(String filename) {
        String stem = filename;
        int dot = stem.lastIndexOf('.');
        if (dot > 0) {
            stem = stem.substring(0, dot);
        }
        stem = stem.replace('_', ' ').replace('-', ' ').trim();
        if (stem.isEmpty()) {
            return "Аудиотрек";
        }
        return Character.toUpperCase(stem.charAt(0)) + stem.substring(1);
    }

    private static String nowIso() {
        return new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US).format(new Date());
    }

    public static class ImportResult {
        public final int tracks;
        public final int presets;
        public final int audioFiles;

        public ImportResult(int tracks, int presets, int audioFiles) {
            this.tracks = tracks;
            this.presets = presets;
            this.audioFiles = audioFiles;
        }
    }
}
