// The frame of the Saved menus, Past calls and Plans tabs: a column on the
// bench, drawn edge to edge and padded for the system bars, with a title and
// a lede, as the web's `.page` with its `.page-title` and `.lede`. On a
// Wide_Window the column is wider and the cards sit in two columns
// (Requirement 9.2). The lazy version animates its items in and out.
package site.hammerlimbo.onhold.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyGridScope
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import site.hammerlimbo.onhold.ui.theme.OnHoldColors

private fun maxPageWidth(wide: Boolean) = if (wide) 960.dp else 640.dp

private fun sidePadding(wide: Boolean) = if (wide) 32.dp else 16.dp

/** A page whose content is a plain column: Plans. */
@Composable
fun Page(
    title: String,
    lede: String,
    wide: Boolean,
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit,
) {
    Box(
        modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .windowInsetsPadding(WindowInsets.safeDrawing),
        contentAlignment = Alignment.TopCenter,
    ) {
        Column(
            Modifier
                .widthIn(max = maxPageWidth(wide))
                .fillMaxWidth()
                .padding(start = sidePadding(wide), end = sidePadding(wide), top = 28.dp, bottom = 40.dp),
            verticalArrangement = Arrangement.spacedBy(32.dp),
        ) {
            PageHeader(title, lede, wide)
            content()
        }
    }
}

/** The narrowest a card column may be before the cards go back to one column. */
val CardColumnMin = 300.dp

/**
 * A page whose content is a lazy grid of cards: Saved menus and Past calls.
 * The cards sit in as many columns as fit at [CardColumnMin] or wider (one on
 * a phone and on a 7-inch tablet in portrait, two on a 10-inch one). Its
 * items animate in and out (`Modifier.animateItem` in [content]); the header
 * spans every column. It scrolls under the system bars, padded so the last
 * item clears them.
 */
@Composable
fun LazyPage(
    title: String,
    lede: String,
    wide: Boolean,
    modifier: Modifier = Modifier,
    content: LazyGridScope.() -> Unit,
) {
    val bars = WindowInsets.safeDrawing.asPaddingValues()
    val direction = LocalLayoutDirection.current
    Box(modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        LazyVerticalGrid(
            columns = GridCells.Adaptive(CardColumnMin),
            modifier = Modifier.widthIn(max = maxPageWidth(wide)).fillMaxSize(),
            contentPadding = PaddingValues(
                start = sidePadding(wide) + bars.calculateStartPadding(direction),
                end = sidePadding(wide) + bars.calculateEndPadding(direction),
                top = 28.dp + bars.calculateTopPadding(),
                bottom = 40.dp + bars.calculateBottomPadding(),
            ),
            horizontalArrangement = Arrangement.spacedBy(24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            item(key = "page-header", span = { GridItemSpan(maxLineSpan) }) {
                PageHeader(title, lede, wide, Modifier.padding(bottom = 16.dp))
            }
            content()
        }
    }
}

@Composable
private fun PageHeader(title: String, lede: String, wide: Boolean, modifier: Modifier = Modifier) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(
            text = title,
            style = if (wide) MaterialTheme.typography.displaySmall else MaterialTheme.typography.headlineLarge,
            color = OnHoldColors.Text,
            modifier = Modifier.semantics { heading() },
        )
        Text(
            text = lede,
            style = MaterialTheme.typography.bodyLarge,
            color = OnHoldColors.Text2,
            modifier = Modifier.widthIn(max = 620.dp),
        )
    }
}

/** A section title inside a page. */
@Composable
fun SectionTitle(text: String, modifier: Modifier = Modifier) {
    Text(
        text = text,
        style = MaterialTheme.typography.headlineSmall,
        color = OnHoldColors.Text,
        modifier = modifier.semantics { heading() },
    )
}
