import { Component, onMounted, onWillUpdateProps, useChildSubEnv, useState } from "@odoo/owl";
import { ActionPanel } from "@mail/discuss/core/common/action_panel";
import { useService } from "@web/core/utils/hooks";
import { MessageCardList } from "@mail/core/common/message_card_list";
import { Message } from "@mail/core/common/message";
import { assignGetter } from "@mail/utils/common/misc";

/**
 * @typedef {Object} Props
 * @property {import("@mail/core/common/thread_model").Thread} thread
 */
export class MessageRepliesPanel extends Component {
    static template = "mail.MessageRepliesPanel";
    static components = { ActionPanel, MessageCardList, Message };
    static props = ["message", "thread"];

    setup() {
        super.setup();
        this.store = useService("mail.store");
        this.state = useState({ showLoading: false, isFetching: false });
        onWillUpdateProps(async (nextProps) => {
            if (this.props.thread.notEq(nextProps.thread)) {
                this.env.messageReplies?.close();
            }
            if (this.props.message.notEq(nextProps.message)) {
                this.fetchDescendants(nextProps.message);
            }
        });
        useChildSubEnv({
            closeActionPanel: () => this.env.messageReplies.close(),
            getCurrentThread: () => this.props.thread,
            inMessageRepliesPanel: assignGetter({}, { message: () => this.props.message }),
        });
        onMounted(() => {
            this.fetchDescendants(this.props.message);
        });
    }

    async fetchDescendants(message) {
        const loadingTimeoutId = setTimeout(() => (this.state.showLoading = true), 1000);
        this.state.isFetching = true;
        try {
            await this.store.fetchStoreData("message_descendants", { id: message.id });
        } finally {
            clearTimeout(loadingTimeoutId);
            this.state.showLoading = false;
            this.state.isFetching = false;
        }
    }
}
