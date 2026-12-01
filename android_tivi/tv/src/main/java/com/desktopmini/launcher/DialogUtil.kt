package com.desktopmini.launcher

import android.app.Dialog
import android.os.Build
import android.view.View
import android.view.WindowInsets
import android.view.WindowManager

/**
 * Hiện hộp thoại mà KHÔNG làm hiện thanh trạng thái / thanh đa nhiệm: cửa sổ hộp thoại mặc định không có cờ
 * toàn màn hình nên vừa hiện là hệ thống kéo hai thanh đó ra. Đặt cờ toàn màn hình cho cửa sổ hộp thoại
 * trước khi nó nhận focus (cùng cách với MainActivity.showDialogImmersive).
 */
@Suppress("DEPRECATION")
fun showImmersiveDialog(dlg: Dialog) {
    val w = dlg.window
    w?.setFlags(WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE, WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE)
    dlg.show()
    if (w != null) {
        w.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_FULLSCREEN
            or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY)
        if (Build.VERSION.SDK_INT >= 30) {
            w.insetsController?.let { c ->
                c.systemBarsBehavior = android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                c.hide(WindowInsets.Type.navigationBars() or WindowInsets.Type.statusBars())
            }
        }
        w.clearFlags(WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE)
    }
}
