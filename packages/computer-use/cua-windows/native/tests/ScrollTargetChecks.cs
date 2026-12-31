// A scroll without the system mouse acts on the innermost scrollable element at the point, or on none.
using DeepSeek.Cua.Protocol;

internal static class ScrollTargetChecks
{
    internal static void Run(Action<bool, string> check)
    {
        var list = new Node("list", Scrolls: true, Children: [new("row", Children: [new("text")])]);
        var page = new Node("page", Scrolls: true, Children: [new("header", Contains: false, Scrolls: true), list]);
        var window = new Node("window", Children: [page]);
        check(Find(window) == "list", "The innermost scrollable element at the point scrolls");
        check(Find(new("window", Children: [page with { Children = [list with { Contains = false }] }])) == "page",
            "A scrollable element beside the point does not scroll");
        check(Find(new("window", Children: [new("canvas")])) is null, "A window without a scrollable element at the point reports none");
        check(Find(new("window", Children: [new("cover"), page])) == "list", "The search continues past an element that does not scroll");
        check(Find(window, maximumElements: 1) == "page", "At the read limit, the enclosing scrollable element is used");

        check(Enumerable.Range(0, 3).Select(line => ScrollTarget.Direction(2, line)).SequenceEqual([-1, -1, 0]),
            "Positive lines move toward the start and stop after the requested count");
        check(ScrollTarget.Direction(-1, 0) == 1 && ScrollTarget.Direction(0, 0) == 0,
            "Negative lines move toward the end, and an axis without lines stays");
    }

    private sealed record Node(string Name, bool Contains = true, bool Scrolls = false, Node[]? Children = null);

    private static string? Find(Node root, int maximumElements = 100)
    {
        var siblings = new Dictionary<Node, Node?>(ReferenceEqualityComparer.Instance);
        void Link(Node node)
        {
            var children = node.Children ?? [];
            for (var i = 0; i < children.Length; i++)
            {
                siblings[children[i]] = i + 1 < children.Length ? children[i + 1] : null;
                Link(children[i]);
            }
        }
        Link(root);
        return ScrollTarget.Find(root, node => node.Children?.FirstOrDefault(), node => siblings[node],
            node => node.Contains, node => node.Scrolls, maximumElements)?.Name;
    }
}
