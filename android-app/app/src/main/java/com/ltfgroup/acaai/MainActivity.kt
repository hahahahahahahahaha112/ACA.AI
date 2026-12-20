package com.ltfgroup.acaai

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.ltfgroup.acaai.ui.AcaApp
import com.ltfgroup.acaai.ui.AcaViewModel
import com.ltfgroup.acaai.ui.theme.AcaTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            val vm: AcaViewModel = viewModel()
            val themeMode = vm.themeMode.collectAsStateWithLifecycle().value
            AcaTheme(themeMode = themeMode) {
                AcaApp(vm = vm)
            }
        }
    }
}
