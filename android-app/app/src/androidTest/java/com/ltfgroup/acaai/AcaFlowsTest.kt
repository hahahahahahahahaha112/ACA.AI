package com.ltfgroup.acaai

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import org.junit.Rule
import org.junit.Test

class AcaFlowsTest {
    @get:Rule
    val rule = createAndroidComposeRule<MainActivity>()

    @Test
    fun halloInitialScreenAndRecentChatsMenuWork() {
        rule.onNodeWithTag("initial_greeting_hallo").assertIsDisplayed()
        rule.onNodeWithTag("overflow_menu_btn").performClick()
        rule.onNodeWithText("Recent Chats").performClick()
        rule.onNodeWithText("Belum ada percakapan tersimpan.").assertIsDisplayed()
    }

    @Test
    fun webSearchModeIsVisible() {
        rule.onNodeWithText("Cari Web").assertIsDisplayed()
    }

    @Test
    fun attachmentPickerIsAvailable() {
        rule.onNodeWithContentDescription("Lampirkan file").assertIsDisplayed()
    }
}
