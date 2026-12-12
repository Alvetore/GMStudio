package com.rpg.soundscape;

import android.os.Build;
import android.util.Log;

import java.io.Closeable;
import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;

/**
 * Staging and rollback for one library import, serialized by LibraryStore.
 * A pending directory survives a process exit. Until the commit rename, each
 * published file has either its original in old/ or a marker in created/.
 */
final class LibraryTransaction implements Closeable {
    private final File root;
    private final File pending;
    private final File staged;
    private final File previous;
    private final File created;
    private final File finished;

    LibraryTransaction(File root) throws IOException {
        this.root = root;
        pending = new File(root, ".import-pending");
        finished = new File(root, ".import-finished");
        staged = new File(pending, "staged");
        previous = new File(pending, "old");
        created = new File(pending, "created");
        recover(root);
        if (!staged.mkdirs() || !previous.mkdir() || !created.mkdir()) {
            throw new IOException("Не удалось подготовить каталог переноса");
        }
    }

    File stage(File target) {
        return new File(staged, target.getName());
    }

    private static File target(File root, String name) {
        String folder = "library.json".equals(name) || "presets.json".equals(name)
                ? "data" : "audio_library";
        return new File(new File(root, folder), name);
    }

    static void move(File from, File to) throws IOException {
        // App-private files on the same filesystem. Never unlink the target
        // before rename, even when replacing an existing metadata file.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Files.move(from.toPath(), to.toPath(), StandardCopyOption.ATOMIC_MOVE,
                    StandardCopyOption.REPLACE_EXISTING);
        } else if (!from.renameTo(to)) {
            throw new IOException("Не удалось заменить " + to.getName());
        }
    }

    void commit() throws IOException {
        for (File file : files(staged)) {
            String name = file.getName();
            File dest = target(root, name);
            if (dest.isFile()) {
                move(dest, new File(previous, name));
            } else if (dest.exists() || !new File(created, name).createNewFile()) {
                throw new IOException("Не удалось подготовить замену " + name);
            }
            move(file, dest);
        }
        move(pending, finished);
        try {
            discard(finished);
        } catch (IOException e) {
            Log.w("LibraryStore", "Will retry import cleanup on startup", e);
        }
    }

    static void recover(File root) throws IOException {
        discard(new File(root, ".import-finished"));
        File pending = new File(root, ".import-pending");
        if (!pending.exists()) return;
        for (File marker : files(new File(pending, "created"))) {
            File dest = target(root, marker.getName());
            if (dest.exists() && !dest.delete()) throw new IOException("Ошибка отката " + dest.getName());
            if (!marker.delete()) throw new IOException("Ошибка очистки переноса");
        }
        for (File original : files(new File(pending, "old"))) {
            move(original, target(root, original.getName()));
        }
        discard(pending);
    }

    private static File[] files(File directory) throws IOException {
        if (!directory.exists()) return new File[0];
        File[] children = directory.listFiles();
        if (children == null) throw new IOException("Ошибка чтения каталога переноса");
        return children;
    }

    private static void discard(File dir) throws IOException {
        if (!dir.exists()) return;
        for (File child : files(dir)) {
            if (child.isDirectory()) discard(child);
            else if (!child.delete()) throw new IOException("Ошибка очистки переноса");
        }
        if (!dir.delete()) throw new IOException("Ошибка удаления каталога переноса");
    }

    @Override public void close() throws IOException {
        if (pending.exists()) recover(root);
    }
}
