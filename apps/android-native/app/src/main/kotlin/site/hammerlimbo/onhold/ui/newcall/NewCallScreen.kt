// The real-call page of the Call tab, as the web's New call: the sample's
// sticker on top ("See how it works"), then the one flow for a real company:
// sign in with a texted code, choose the company from a dropdown (or type its
// number), say what the call is about, optionally the account number, and one
// green button that names the company. The phone rings when a person answers.
// Every change of step moves (AnimatedContent, springs, haptics) and every
// motion has its still version when the system's animations are off.
package site.hammerlimbo.onhold.ui.newcall

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuAnchorType
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch
import site.hammerlimbo.onhold.net.Company
import site.hammerlimbo.onhold.ui.motion.pressFeedback
import site.hammerlimbo.onhold.ui.motion.rememberReducedMotion
import site.hammerlimbo.onhold.ui.motion.riseTransform
import site.hammerlimbo.onhold.ui.theme.OnHoldColors
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme

private val FieldShape = RoundedCornerShape(12.dp)

@Composable
fun NewCallScreen(
    model: NewCallModel,
    wide: Boolean,
    callLive: Boolean,
    onSample: () -> Unit,
    onBackToCall: () -> Unit,
    onStarted: () -> Unit,
    modifier: Modifier = Modifier,
    /** The form as it first shows (filled in for the store screenshots). */
    initialForm: CallForm = CallForm(),
) {
    val reduced = rememberReducedMotion()
    val signIn by model.signIn.collectAsStateWithLifecycle()
    LaunchedEffect(model) { model.refresh() }
    Box(
        modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .windowInsetsPadding(WindowInsets.safeDrawing),
        contentAlignment = Alignment.TopCenter,
    ) {
        Column(
            Modifier
                .widthIn(max = if (wide) 600.dp else 560.dp)
                .fillMaxWidth()
                .padding(horizontal = if (wide) 32.dp else 16.dp, vertical = 20.dp),
            verticalArrangement = Arrangement.spacedBy(20.dp),
        ) {
            if (!callLive) SampleSticker(onSample)
            Text(
                "Call a company",
                style = MaterialTheme.typography.headlineMedium.copy(fontWeight = FontWeight(800)),
                color = OnHoldColors.Text,
                modifier = Modifier.semantics { heading() },
            )
            Text(
                "On Hold calls, works the menu, waits on hold, and rings your phone the moment a person answers.",
                style = MaterialTheme.typography.bodyLarge,
                color = OnHoldColors.Text2,
            )
            if (callLive) {
                Panel {
                    Text("Your call is still going.", style = MaterialTheme.typography.titleMedium, color = OnHoldColors.Text)
                    GreenButton("Back to your call", busy = false, onClick = onBackToCall)
                }
            } else {
                AnimatedContent(
                    targetState = signIn::class,
                    transitionSpec = { riseTransform(reduced) },
                    label = "sign-in step",
                ) { step ->
                    when (step) {
                        SignIn.Loading::class -> Text("Checking your sign-in…", color = OnHoldColors.Text3)
                        SignIn.Offline::class -> Panel {
                            Text("You’re offline. Real calls need a connection; the sample works without one.", color = OnHoldColors.Text2)
                            TextButton(onClick = { model.refresh() }) { Text("Try again") }
                        }
                        SignIn.SignedOut::class -> SignInCard(model)
                        SignIn.CodeSent::class -> CodeCard(model)
                        else -> (signIn as? SignIn.SignedIn)?.let { CallFormCard(model, it, onStarted, initialForm) }
                    }
                }
            }
        }
    }
}

/** The sample, one tap away: a paper sticker, slightly tilted, that names no audience. */
@Composable
fun SampleSticker(onClick: () -> Unit, modifier: Modifier = Modifier) {
    val press = remember { MutableInteractionSource() }
    val reduced = rememberReducedMotion()
    Column(
        modifier
            .rotate(if (reduced) 0f else -1.5f)
            .pressFeedback(press, reduced)
            .clip(RoundedCornerShape(14.dp))
            .background(OnHoldColors.Paper)
            .clickable(interactionSource = press, indication = null, role = Role.Button, onClickLabel = "Try a sample call", onClick = onClick)
            .padding(horizontal = 18.dp, vertical = 14.dp)
            .testTag("sample-sticker"),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text("See how it works", style = MaterialTheme.typography.labelLarge, color = OnHoldColors.Ink2)
        Text("Try a sample call  →", style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight(850), fontSize = 22.sp), color = OnHoldColors.Ink)
        Text("No sign-in · about 2 minutes", style = MaterialTheme.typography.bodyMedium, color = OnHoldColors.Ink2)
    }
}

@Composable
private fun Panel(content: @Composable () -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(OnHoldColors.Panel)
            .border(1.dp, OnHoldColors.Line, RoundedCornerShape(16.dp))
            .padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) { content() }
}

@Composable
private fun Problem(text: String?) {
    AnimatedVisibility(visible = text != null, enter = fadeIn() + expandVertically(), exit = fadeOut() + shrinkVertically()) {
        Text(text.orEmpty(), color = OnHoldColors.Red, style = MaterialTheme.typography.bodyMedium)
    }
}

@Composable
private fun GreenButton(text: String, busy: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val press = remember { MutableInteractionSource() }
    val haptics = LocalHapticFeedback.current
    Button(
        onClick = {
            haptics.performHapticFeedback(HapticFeedbackType.Confirm)
            onClick()
        },
        enabled = !busy,
        interactionSource = press,
        shape = RoundedCornerShape(14.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = OnHoldTheme.signals.green,
            contentColor = OnHoldColors.Ink,
            disabledContainerColor = OnHoldColors.Panel3,
            disabledContentColor = OnHoldColors.Text2,
        ),
        modifier = modifier.pressFeedback(press).fillMaxWidth().heightIn(min = 56.dp),
    ) {
        Text(if (busy) "One moment…" else text, style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight(800)))
    }
}

@Composable
private fun fieldColors() = OutlinedTextFieldDefaults.colors(
    focusedBorderColor = OnHoldTheme.signals.green,
    unfocusedBorderColor = OnHoldColors.Line2,
    focusedTextColor = OnHoldColors.Text,
    unfocusedTextColor = OnHoldColors.Text,
    cursorColor = OnHoldTheme.signals.green,
)

@Composable
private fun SignInCard(model: NewCallModel) {
    var phone by rememberSaveable { mutableStateOf("") }
    val busy by model.busy.collectAsStateWithLifecycle()
    val problem by model.signInProblem.collectAsStateWithLifecycle()
    Panel {
        Text("Sign in for real calls", style = MaterialTheme.typography.titleMedium, color = OnHoldColors.Text, modifier = Modifier.semantics { heading() })
        OutlinedTextField(
            value = phone,
            onValueChange = { phone = it.take(20) },
            label = { Text("Your mobile number") },
            placeholder = { Text("+1 or +91, then the number") },
            supportingText = { Text("A US, Canadian or Indian mobile. We text it a code, and On Hold rings it when a person answers.") },
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
            shape = FieldShape,
            colors = fieldColors(),
            modifier = Modifier.fillMaxWidth().testTag("phone-field"),
        )
        Problem(problem)
        GreenButton("Text me a code", busy = busy, onClick = { model.sendCode(phone) })
    }
}

@Composable
private fun CodeCard(model: NewCallModel) {
    var code by rememberSaveable { mutableStateOf("") }
    val busy by model.busy.collectAsStateWithLifecycle()
    val problem by model.signInProblem.collectAsStateWithLifecycle()
    Panel {
        Text("Type the code we texted you", style = MaterialTheme.typography.titleMedium, color = OnHoldColors.Text, modifier = Modifier.semantics { heading() })
        OutlinedTextField(
            value = code,
            onValueChange = { code = it.filter(Char::isDigit).take(8) },
            label = { Text("Code") },
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
            shape = FieldShape,
            colors = fieldColors(),
            modifier = Modifier.fillMaxWidth().testTag("code-field"),
        )
        Problem(problem)
        GreenButton("Sign in", busy = busy, onClick = { model.verify(code) })
        TextButton(onClick = { model.changeNumber() }) { Text("Use another number", color = OnHoldColors.Text2) }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CallFormCard(model: NewCallModel, signedIn: SignIn.SignedIn, onStarted: () -> Unit, initialForm: CallForm) {
    val reduced = rememberReducedMotion()
    val companies by model.companies.collectAsStateWithLifecycle()
    val busy by model.busy.collectAsStateWithLifecycle()
    var form by remember { mutableStateOf(initialForm) }
    var problems by remember { mutableStateOf(FormProblems()) }
    var showAccount by rememberSaveable { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val chosen: Company? = companies.firstOrNull { it.id == form.companyId }

    Panel {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Box(Modifier.size(8.dp).clip(CircleShape).background(OnHoldTheme.signals.green))
            Text(
                "Signed in as ${signedIn.account.maskedPhone}",
                style = MaterialTheme.typography.bodyLarge,
                color = OnHoldColors.Text,
                modifier = Modifier.weight(1f),
            )
            TextButton(onClick = { model.signOut() }) { Text("Sign out", color = OnHoldColors.Text2) }
        }

        Text("Who should On Hold call?", style = MaterialTheme.typography.titleMedium, color = OnHoldColors.Text)
        AnimatedContent(targetState = form.typingNumber, transitionSpec = { riseTransform(reduced) }, label = "company or number") { typing ->
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                if (!typing) {
                    var open by remember { mutableStateOf(false) }
                    ExposedDropdownMenuBox(expanded = open, onExpandedChange = { open = it }) {
                        OutlinedTextField(
                            value = chosen?.name ?: "",
                            onValueChange = {},
                            readOnly = true,
                            label = { Text("Choose a company") },
                            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = open) },
                            singleLine = true,
                            shape = FieldShape,
                            colors = fieldColors(),
                            modifier = Modifier
                                .menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable)
                                .fillMaxWidth()
                                .testTag("company-dropdown"),
                        )
                        DropdownMenu(
                            expanded = open,
                            onDismissRequest = { open = false },
                            modifier = Modifier.exposedDropdownSize(),
                            containerColor = OnHoldColors.Panel2,
                        ) {
                            if (companies.isEmpty()) {
                                DropdownMenuItem(text = { Text("No companies yet") }, onClick = { open = false }, enabled = false)
                            }
                            for (company in companies) {
                                DropdownMenuItem(
                                    text = { Text(company.name) },
                                    onClick = {
                                        form = form.copy(companyId = company.id)
                                        problems = problems.copy(company = null)
                                        open = false
                                    },
                                    contentPadding = ExposedDropdownMenuDefaults.ItemContentPadding,
                                )
                            }
                        }
                    }
                    TextButton(onClick = { form = form.copy(typingNumber = true, companyId = null) }) {
                        Text("Or type their customer-service number", color = OnHoldColors.Text2)
                    }
                } else {
                    OutlinedTextField(
                        value = form.number,
                        onValueChange = { form = form.copy(number = it.take(24)); problems = problems.copy(company = null) },
                        label = { Text("Their toll-free number") },
                        supportingText = { Text("US and Canada only. On Hold calls the number on its own list for that company.") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                        shape = FieldShape,
                        colors = fieldColors(),
                        modifier = Modifier.fillMaxWidth().testTag("number-field"),
                    )
                    TextButton(onClick = { form = form.copy(typingNumber = false, number = "") }) {
                        Text("Choose from the list instead", color = OnHoldColors.Text2)
                    }
                }
            }
        }
        Problem(problems.company)

        OutlinedTextField(
            value = form.reason,
            onValueChange = { form = form.copy(reason = it.take(REASON_MAX + 20)); problems = problems.copy(reason = null) },
            label = { Text("What the call is about") },
            placeholder = { Text("Charged twice, need a refund") },
            minLines = 2,
            shape = FieldShape,
            colors = fieldColors(),
            modifier = Modifier.fillMaxWidth().testTag("reason-field"),
        )
        Problem(problems.reason)

        AnimatedContent(targetState = showAccount, transitionSpec = { riseTransform(reduced) }, label = "account number") { show ->
            if (!show) {
                TextButton(onClick = { showAccount = true }) { Text("Add your account number with them (optional)", color = OnHoldColors.Text2) }
            } else {
                OutlinedTextField(
                    value = form.accountNumber,
                    onValueChange = { form = form.copy(accountNumber = it.take(40)); problems = problems.copy(accountNumber = null) },
                    label = { Text("Your account number with them (optional)") },
                    supportingText = { Text("Entered only if their phone menu asks for it, on this call only. Never saved or shown.") },
                    singleLine = true,
                    shape = FieldShape,
                    colors = fieldColors(),
                    modifier = Modifier.fillMaxWidth().testTag("account-field"),
                )
            }
        }
        Problem(problems.accountNumber)

        Text(
            "When a person picks up, your phone rings. Answer it and press 1 to join.",
            style = MaterialTheme.typography.bodyMedium,
            color = OnHoldColors.Text2,
        )
        Problem(problems.call)
        GreenButton(
            text = "Call ${chosen?.name ?: if (form.typingNumber) "this number" else "the company"}",
            busy = busy,
            onClick = {
                scope.launch {
                    val result = model.call(form)
                    problems = result
                    if (result.none) onStarted()
                }
            },
            modifier = Modifier.testTag("call-button"),
        )
    }
}
