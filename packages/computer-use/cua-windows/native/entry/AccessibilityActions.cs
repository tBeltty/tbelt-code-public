// Actions use retained UIA references only after snapshot and window validation.
using System.Globalization;
using System.Text.Json;
using System.Windows.Automation;
using System.Windows.Automation.Text;
using DeepSeek.Cua.Protocol;

namespace DeepSeek.Cua.Windows;

internal static class AccessibilityActions
{
    private static T Pattern<T>(AutomationElement element, AutomationPattern pattern, RequestContext context) where T : BasePattern
    {
        object? value = null;
        if (!context.Ax(() => element.TryGetCurrentPattern(pattern, out value)))
            throw new NativeFailure("UNSUPPORTED", "The control does not expose this accessibility action");
        return (T)value!;
    }

    internal static string[] Actions(ElementReference reference, RequestContext context)
    {
        var supported = context.Ax(reference.Element.GetSupportedPatterns).ToHashSet();
        return PatternActions.Names(pattern => supported.Contains(pattern.Pattern));
    }

    /// <summary>Validates an accessibility action and its argument, and returns the step that performs it.</summary>
    internal static Action ResolvePerform(ElementReference reference, string action, JsonElement? argument, RequestContext context)
    {
        var operation = PatternActions.Resolve(action, argument);
        var pattern = Pattern<BasePattern>(reference.Element, operation.Pattern, context);
        return () =>
        {
            try { context.Ax(() => { operation.Invoke(pattern); return true; }); }
            catch (ArgumentException)
            {
                throw new NativeFailure("INVALID_ARGUMENT", $"The control rejected the argument for {action}; check its accepted values before retrying");
            }
            catch (InvalidOperationException error) when (error is not ElementNotEnabledException)
            {
                throw new NativeFailure("UNSUPPORTED", $"The control could not complete {action} in its current state; read fresh state before further input");
            }
        };
    }

    /// <summary>Returns the step that performs the element's default action: invoke, else select, else toggle; null
    /// when the element supports none of them.</summary>
    internal static Action? ResolveInvoke(ElementReference reference, RequestContext context)
    {
        object? pattern = null;
        var element = reference.Element;
        if (context.Ax(() => element.TryGetCurrentPattern(InvokePattern.Pattern, out pattern)))
            return () => context.Ax(() => { ((InvokePattern)pattern!).Invoke(); return true; });
        if (context.Ax(() => element.TryGetCurrentPattern(SelectionItemPattern.Pattern, out pattern)))
            return () => context.Ax(() => { ((SelectionItemPattern)pattern!).Select(); return true; });
        if (context.Ax(() => element.TryGetCurrentPattern(TogglePattern.Pattern, out pattern)))
            return () => context.Ax(() => { ((TogglePattern)pattern!).Toggle(); return true; });
        return null;
    }

    /// <summary>Validates a value against the element's value or range pattern, and returns the step that sets it.</summary>
    internal static Action ResolveSetValue(ElementReference reference, JsonElement value, RequestContext context)
    {
        if (value.ValueKind is not (JsonValueKind.String or JsonValueKind.Number)
            || value.ValueKind == JsonValueKind.Number && (!value.TryGetDouble(out var numeric) || !double.IsFinite(numeric)))
            throw new NativeFailure("INVALID_ARGUMENT", "The value must be a string or a finite number");
        object? pattern = null;
        if (context.Ax(() => reference.Element.TryGetCurrentPattern(ValuePattern.Pattern, out pattern)))
        {
            var setter = (ValuePattern)pattern!;
            if (context.Ax(() => setter.Current.IsReadOnly)) throw new NativeFailure("UNSUPPORTED", "The control value is read-only");
            var text = value.ValueKind == JsonValueKind.String
                ? value.GetString()! : value.GetDouble().ToString("G", CultureInfo.InvariantCulture);
            return () => context.Ax(() => { setter.SetValue(text); return true; });
        }
        var number = double.NaN;
        if (value.ValueKind == JsonValueKind.Number) { if (!value.TryGetDouble(out number)) number = double.NaN; }
        else if (!double.TryParse(value.GetString(), NumberStyles.Float, CultureInfo.InvariantCulture, out number)) number = double.NaN;
        if (!double.IsFinite(number)) throw new NativeFailure("INVALID_ARGUMENT", "This control requires a finite numeric value");
        var range = Pattern<RangeValuePattern>(reference.Element, RangeValuePattern.Pattern, context);
        var current = context.Ax(() => range.Current);
        if (current.IsReadOnly || number < current.Minimum || number > current.Maximum)
            throw new NativeFailure("UNSUPPORTED", "The control cannot accept this value");
        return () => context.Ax(() => { range.SetValue(number); return true; });
    }

    /// <summary>Elements read to find what a scroll acts on, before it uses the innermost scrollable one found so far.</summary>
    private const int MaximumScrollSearch = 2000;

    /// <summary>Finds the control at the point that scrolls through accessibility, and returns the step that scrolls it.
    /// Neither moves the pointer, changes focus or sends input. When no control there scrolls, the operation is refused
    /// with SYSTEM_INPUT_REQUIRED.</summary>
    internal static Action ResolveScroll(WindowState window, WindowGeometry geometry, double x, double y, int deltaX, int deltaY,
        RequestContext context)
    {
        static NativeFailure SystemInputRequired() => new("SYSTEM_INPUT_REQUIRED",
            "The control at this point does not scroll through accessibility, so nothing was scrolled. Only the system mouse can scroll it. "
            + "Use another action, such as a scroll bar or a key. If system input is available and the task needs this scroll, "
            + "repeat it with useSystemInput: true, which asks the user.");
        static ScrollAmount Amount(int delta, int line) => ScrollTarget.Direction(delta, line) switch
        {
            < 0 => ScrollAmount.SmallDecrement, > 0 => ScrollAmount.SmallIncrement, _ => ScrollAmount.NoAmount,
        };
        var point = WindowState.Point(geometry, x, y);
        var cache = new CacheRequest { AutomationElementMode = AutomationElementMode.Full, TreeScope = TreeScope.Element };
        cache.Add(AutomationElement.BoundingRectangleProperty);
        cache.Add(ScrollPattern.HorizontallyScrollableProperty);
        cache.Add(ScrollPattern.VerticallyScrollableProperty);
        var root = context.Ax(() => AutomationElement.FromHandle(window.Handle).GetUpdatedCache(cache));
        var target = ScrollTarget.Find(root,
            element => context.Ax(() => TreeWalker.ControlViewWalker.GetFirstChild(element, cache)),
            element => context.Ax(() => TreeWalker.ControlViewWalker.GetNextSibling(element, cache)),
            element => element.GetCachedPropertyValue(AutomationElement.BoundingRectangleProperty) is System.Windows.Rect { IsEmpty: false } bounds
                && bounds.Contains(point.X, point.Y),
            element => (deltaX == 0 || element.GetCachedPropertyValue(ScrollPattern.HorizontallyScrollableProperty) is true)
                && (deltaY == 0 || element.GetCachedPropertyValue(ScrollPattern.VerticallyScrollableProperty) is true),
            MaximumScrollSearch) ?? throw SystemInputRequired();
        var pattern = Pattern<ScrollPattern>(target, ScrollPattern.Pattern, context);
        return () =>
        {
            for (var line = 0; line < Math.Max(Math.Abs(deltaX), Math.Abs(deltaY)); line++)
            {
                try { context.Ax(() => { pattern.Scroll(Amount(deltaX, line), Amount(deltaY, line)); return true; }); }
                catch (Exception error) when (error is ArgumentException or InvalidOperationException && error is not ElementNotEnabledException)
                {
                    if (line == 0) throw SystemInputRequired();
                    throw new NativeFailure("UNSUPPORTED", "The control stopped before the requested distance; read fresh state before further input");
                }
            }
        };
    }

    /// <summary>Finds the requested text and changes nothing; the returned step selects it.</summary>
    internal static Action ResolveSelectText(ElementReference reference, string text, string? prefix, string? suffix,
        string selectionType, RequestContext context)
    {
        var pattern = Pattern<TextPattern>(reference.Element, TextPattern.Pattern, context);
        if (context.Ax(() => pattern.SupportedTextSelection) == SupportedTextSelection.None)
            throw new NativeFailure("UNSUPPORTED", "The control does not support text selection");
        var document = context.Ax(() => pattern.DocumentRange);
        var value = context.Ax(() => document.GetText(context.Config.MaxResponseBytes));
        var expected = TextSelection.Find(value, text, prefix, suffix);
        var search = context.Ax(document.Clone);
        TextPatternRange? selected = null;
        while (true)
        {
            context.Check();
            var found = context.Ax(() => search.FindText(text, false, false));
            if (found is null) break;
            var before = context.Ax(document.Clone);
            context.Ax(() => { before.MoveEndpointByRange(TextPatternRangeEndpoint.End, found, TextPatternRangeEndpoint.Start); return true; });
            if (context.Ax(() => before.GetText(context.Config.MaxResponseBytes)).Length == expected.Start) { selected = found; break; }
            var oldStart = context.Ax(search.Clone);
            context.Ax(() => { search.MoveEndpointByRange(TextPatternRangeEndpoint.Start, found, TextPatternRangeEndpoint.Start);
                search.MoveEndpointByUnit(TextPatternRangeEndpoint.Start, TextUnit.Character, 1); return true; });
            if (context.Ax(() => search.CompareEndpoints(TextPatternRangeEndpoint.Start, oldStart, TextPatternRangeEndpoint.Start)) <= 0) break;
        }
        if (selected is null || context.Ax(() => selected.GetText(context.Config.MaxResponseBytes)) != text)
            throw new NativeFailure("SELECTION_CHANGED", "The control text changed; read fresh state before selecting");
        if (selectionType == "cursor_before")
            context.Ax(() => { selected.MoveEndpointByRange(TextPatternRangeEndpoint.End, selected, TextPatternRangeEndpoint.Start); return true; });
        else if (selectionType == "cursor_after")
            context.Ax(() => { selected.MoveEndpointByRange(TextPatternRangeEndpoint.Start, selected, TextPatternRangeEndpoint.End); return true; });
        return () =>
        {
            context.Ax(() => { selected.Select(); return true; });
            var actual = context.Ax(pattern.GetSelection);
            if (actual.Length != 1 || context.Ax(() => actual[0].CompareEndpoints(TextPatternRangeEndpoint.Start, selected, TextPatternRangeEndpoint.Start)) != 0
                || context.Ax(() => actual[0].CompareEndpoints(TextPatternRangeEndpoint.End, selected, TextPatternRangeEndpoint.End)) != 0)
                throw new NativeFailure("SELECTION_CHANGED", "The control did not retain the requested selection; read fresh state");
        };
    }
}
