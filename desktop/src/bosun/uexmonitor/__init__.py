"""The UEX monitor on the desktop (feature 072): a Windows
notification when one of the player's watches found a listing.

The desktop app sends nothing here. Watches are made on the website
(Trade → UEX monitor); a server-side job checks them. This package
only reads its owner's own hits, once a minute while the setting is
on, and folds whatever is new into ONE notification.
"""

SITE_TAB = "https://sc-bosun.space/trade/monitor"
