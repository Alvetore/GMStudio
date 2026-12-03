package com.rpg.soundscape;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/**
 * The player, the tracker backup and the preset import all open the same
 * system picker through the WebView; each must get the file type it asks for.
 */
public class PickerTypesTest {
    @Test
    public void audioInputKeepsTheAudioFilter() {
        assertEquals("audio/*", PickerTypes.mimeType(new String[]{"audio/*"}));
        assertTrue(PickerTypes.isAudio("audio/*"));
    }

    @Test
    public void trackerBackupExtensionBecomesJson() {
        assertEquals("application/json",
                PickerTypes.mimeType(new String[]{".json", "application/json"}));
        assertFalse(PickerTypes.isAudio("application/json"));
    }

    @Test
    public void extensionOnlyAcceptListIsMapped() {
        assertEquals("application/json", PickerTypes.mimeType(new String[]{".json"}));
        assertEquals("text/plain", PickerTypes.mimeType(new String[]{".txt"}));
    }

    @Test
    public void unknownExtensionFallsThroughToTheNextEntryOrEverything() {
        assertEquals("application/json",
                PickerTypes.mimeType(new String[]{".weird", ".JSON"}));
        assertEquals("*/*", PickerTypes.mimeType(new String[]{".weird"}));
    }

    @Test
    public void missingAcceptListAcceptsAnyFile() {
        assertEquals("*/*", PickerTypes.mimeType(new String[]{""}));
        assertEquals("*/*", PickerTypes.mimeType(null));
    }
}
