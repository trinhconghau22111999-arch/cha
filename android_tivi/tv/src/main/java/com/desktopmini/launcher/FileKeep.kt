package com.desktopmini.launcher

import android.content.Context
import java.io.File

/** Giá trị "không bao giờ tự xoá". */
const val KEEP_FOREVER = -1L

/**
 * Cài đặt thời gian xoá tệp trong trang "Tệp" - MỘT cài đặt chung cho tất cả tệp.
 * Mặc định 1 giờ; đổi sang 1 ngày / 3 ngày / 7 ngày / 1 tháng / vĩnh viễn.
 * Thời gian tính từ lúc tệp về (lastModified).
 */
object FileKeep {
    private const val HOUR = 60L * 60 * 1000
    private const val DAY = 24 * HOUR

    val OPTIONS: List<Pair<String, Long>> = listOf(
        "1 giờ" to HOUR,
        "1 ngày" to DAY,
        "3 ngày" to 3 * DAY,
        "7 ngày" to 7 * DAY,
        "1 tháng" to 30 * DAY,
        "Vĩnh viễn" to KEEP_FOREVER
    )

    const val DEFAULT_MS = HOUR

    private fun prefs(ctx: Context) =
        ctx.applicationContext.getSharedPreferences("file_keep", Context.MODE_PRIVATE)

    fun current(ctx: Context): Long = prefs(ctx).getLong("keep_ms", DEFAULT_MS)

    fun set(ctx: Context, ms: Long) { prefs(ctx).edit().putLong("keep_ms", ms).apply() }

    fun label(ms: Long): String = OPTIONS.firstOrNull { it.second == ms }?.first ?: "1 giờ"

    fun indexOf(ms: Long): Int = OPTIONS.indexOfFirst { it.second == ms }.let { if (it < 0) 0 else it }

    fun expired(ctx: Context, f: File, now: Long = System.currentTimeMillis()): Boolean {
        val keep = current(ctx)
        return keep != KEEP_FOREVER && f.lastModified() < now - keep
    }

    /** Còn bao nhiêu mili-giây trước khi bị xoá; null nếu giữ vĩnh viễn. */
    fun remaining(ctx: Context, f: File, now: Long = System.currentTimeMillis()): Long? {
        val keep = current(ctx)
        return if (keep == KEEP_FOREVER) null else keep - (now - f.lastModified())
    }
}
