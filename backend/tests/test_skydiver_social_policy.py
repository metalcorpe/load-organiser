"""#156 profile visibility and follow rules as plain values (no database)."""

import pytest

from app.skydiver.directory.policy import DirectoryRuleError
from app.skydiver.social import policy
from app.skydiver.social.policy import Facts, Visibility

ANON = Facts()
ANON_WITH_LINK = Facts(holds_link=True)  # not signed in: the link alone is not enough
STRANGER = Facts(signed_in=True)
LINK_HOLDER = Facts(signed_in=True, holds_link=True)
FOLLOWER = Facts(signed_in=True, approved_follower=True)
BLOCKED = Facts(signed_in=True, blocked_either_way=True)
BLOCKED_LINK_HOLDER = Facts(signed_in=True, holds_link=True, blocked_either_way=True)
BLOCKED_FOLLOWER = Facts(
    signed_in=True, approved_follower=True, blocked_either_way=True
)
OWNER = Facts(is_owner=True, signed_in=True)

PRIVATE, LINK, PUBLIC = Visibility.PRIVATE, Visibility.LINK, Visibility.PUBLIC
VIEWERS = {
    "anonymous": ANON,
    "anonymous with the link": ANON_WITH_LINK,
    "signed-in stranger": STRANGER,
    "signed in with the link": LINK_HOLDER,
    "approved follower": FOLLOWER,
    "blocked": BLOCKED,
    "blocked with the link": BLOCKED_LINK_HOLDER,
    "blocked follower": BLOCKED_FOLLOWER,
    "owner": OWNER,
}
# Every visibility x viewer, not hidden by a reviewer: who may open the profile.
SEES = {
    PRIVATE: {"approved follower", "owner"},
    LINK: {"signed in with the link", "approved follower", "owner"},
    PUBLIC: {
        "anonymous",
        "anonymous with the link",
        "signed-in stranger",
        "signed in with the link",
        "approved follower",
        "owner",
    },
}


@pytest.mark.parametrize("visibility", list(Visibility))
@pytest.mark.parametrize("viewer", list(VIEWERS))
def test_profile_visibility_for_every_viewer(
    visibility: Visibility, viewer: str
) -> None:
    facts = VIEWERS[viewer]
    expected = viewer in SEES[visibility]
    assert (
        policy.profile_visible(visibility=visibility, hidden=False, facts=facts)
        is expected
    )
    # Hidden by a reviewer: only the owner still sees it, whatever the visibility.
    assert policy.profile_visible(visibility=visibility, hidden=True, facts=facts) is (
        viewer == "owner"
    )


@pytest.mark.parametrize(
    ("discoverable", "link_access", "visibility"),
    [
        (True, False, PUBLIC),
        (True, True, PUBLIC),  # written by a release that knew only discoverable
        (False, True, LINK),
        (False, False, PRIVATE),  # every profile made before the link level
    ],
)
def test_visibility_is_read_from_the_stored_columns(
    discoverable: bool, link_access: bool, visibility: Visibility
) -> None:
    assert (
        policy.visibility(discoverable=discoverable, link_access=link_access)
        is visibility
    )
    if (discoverable, link_access) != (True, True):
        assert policy.stored(visibility) == {
            "discoverable": discoverable,
            "link_access": link_access,
        }


def test_only_public_profiles_are_searchable() -> None:
    assert [v for v in Visibility if policy.searchable(v)] == [PUBLIC]


def test_chosen_visibility() -> None:
    def chosen(
        value: str | None,
        discoverable: bool | None = None,
        current: Visibility | None = None,
    ) -> Visibility:
        return policy.chosen_visibility(
            value, discoverable=discoverable, current=current
        )

    # New profiles default to the link level; an edit that names nothing keeps it.
    assert chosen(None) is LINK
    assert chosen(None, current=PRIVATE) is PRIVATE
    assert chosen("public", current=PRIVATE) is PUBLIC
    # Clients that only know the old switch: on is public, off is private.
    assert chosen(None, discoverable=True, current=LINK) is PUBLIC
    assert chosen(None, discoverable=False, current=LINK) is PRIVATE
    assert chosen("link", discoverable=False) is LINK  # the new field wins
    assert _code(lambda: chosen("everyone")) == "visibility_invalid"


def test_follow_requests() -> None:
    def refusal(visible: bool, facts: Facts, has_profile: bool = True) -> str | None:
        return policy.may_request_follow(
            visible=visible, facts=facts, requester_has_profile=has_profile
        )

    assert refusal(True, STRANGER) is None
    assert refusal(True, OWNER) == "follow_self"
    assert refusal(False, STRANGER) == "not_found"
    assert refusal(True, BLOCKED) == "not_found"
    assert refusal(True, STRANGER, has_profile=False) == "profile_required"


@pytest.mark.parametrize("visibility", list(Visibility))
@pytest.mark.parametrize(
    "viewer", [v for v, f in VIEWERS.items() if f.signed_in]
)  # asking to follow needs a session
def test_who_may_ask_to_follow(visibility: Visibility, viewer: str) -> None:
    facts = VIEWERS[viewer]
    visible = policy.profile_visible(visibility=visibility, hidden=False, facts=facts)
    refusal = policy.may_request_follow(
        visible=visible, facts=facts, requester_has_profile=True
    )
    if viewer == "owner":
        assert refusal == "follow_self"
    elif viewer in SEES[visibility]:
        assert refusal is None  # includes a link holder on a link-level profile
    else:
        assert refusal == "not_found"  # the same answer as for no profile at all


def _code(call: object) -> str:
    with pytest.raises(DirectoryRuleError) as raised:
        call()  # type: ignore[operator]
    return raised.value.code


def test_profile_fields() -> None:
    assert policy.handle("  Sky_Diver9 ") == "sky_diver9"
    assert _code(lambda: policy.handle("x" * 31)) == "handle_invalid"
    assert _code(lambda: policy.handle("Admin")) == "handle_reserved"
    assert policy.display_name("  A   B ") == "A B"
    assert _code(lambda: policy.display_name("   ")) == "display_name_required"
    assert policy.disciplines(["belly", "belly", "angle"]) == ["belly", "angle"]
    assert _code(lambda: policy.disciplines(["unspecified"])) == "discipline_invalid"
    assert _code(lambda: policy.disciplines(sorted(policy.DISCIPLINES)[:6])) == (
        "too_many_disciplines"
    )
    assert policy.search_query("  Al  ") == "al"
    assert _code(lambda: policy.search_query("a")) == "query_too_short"
