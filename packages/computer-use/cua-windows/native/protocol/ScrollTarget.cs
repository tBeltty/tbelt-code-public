// Chooses the accessibility element that a scroll at one point acts on.
namespace DeepSeek.Cua.Protocol;

/// <summary>Element search for a scroll that uses accessibility instead of the system mouse.</summary>
public static class ScrollTarget
{
    /// <summary>
    /// Returns the innermost element at the point that scrolls, or null when none does. The search enters only
    /// elements at the point, so another window that covers the selected one does not change the result.
    /// </summary>
    /// <param name="root">Element of the selected window; it is assumed to contain the point.</param>
    /// <param name="firstChild">First child of an element, or null.</param>
    /// <param name="nextSibling">Next sibling of an element, or null.</param>
    /// <param name="contains">Whether the bounds of an element contain the point.</param>
    /// <param name="scrolls">Whether an element scrolls on every requested axis.</param>
    /// <param name="maximumElements">Elements to read before the search keeps the best enclosing element.</param>
    public static TElement? Find<TElement>(TElement root, Func<TElement, TElement?> firstChild, Func<TElement, TElement?> nextSibling,
        Func<TElement, bool> contains, Func<TElement, bool> scrolls, int maximumElements) where TElement : class
    {
        var remaining = maximumElements;
        TElement? Visit(TElement element)
        {
            if (remaining > 0)
                for (var child = firstChild(element); child is not null; child = nextSibling(child))
                {
                    remaining--;
                    if (contains(child) && Visit(child) is { } found) return found;
                    if (remaining <= 0) break;
                }
            return scrolls(element) ? element : null;
        }
        return Visit(root);
    }

    /// <summary>
    /// The direction of one line of a scroll on one axis: -1 toward the start, 1 toward the end, or 0 once the axis
    /// has moved its lines. A positive delta reveals content above or to the left.
    /// </summary>
    /// <param name="deltaLines">Requested lines on the axis.</param>
    /// <param name="line">Zero-based line of the scroll.</param>
    public static int Direction(int deltaLines, int line) => line < Math.Abs(deltaLines) ? -Math.Sign(deltaLines) : 0;
}
