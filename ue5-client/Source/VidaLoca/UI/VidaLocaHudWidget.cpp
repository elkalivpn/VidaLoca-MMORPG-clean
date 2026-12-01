#include "VidaLocaHudWidget.h"
#include "Network/VidaLocaApiSubsystem.h"
#include "Network/VidaLocaRealtimeSubsystem.h"

void UVidaLocaHudWidget::NativeConstruct()
{
	Super::NativeConstruct();

	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaApiSubsystem* Api = GI->GetSubsystem<UVidaLocaApiSubsystem>())
		{
			Api->OnProfileUpdated.AddDynamic(this, &UVidaLocaHudWidget::HandleProfileUpdated);
			BP_OnProfileUpdated(Api->GetCachedProfile());
		}
		if (UVidaLocaRealtimeSubsystem* Rt = GI->GetSubsystem<UVidaLocaRealtimeSubsystem>())
		{
			Rt->OnChatMessage.AddDynamic(this, &UVidaLocaHudWidget::HandleChatMessage);
			Rt->OnWorldEvent.AddDynamic(this, &UVidaLocaHudWidget::HandleWorldEvent);
		}
	}
}

void UVidaLocaHudWidget::SendZoneChatMessage(const FString& Message)
{
	if (Message.TrimStartAndEnd().IsEmpty())
	{
		return;
	}
	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaRealtimeSubsystem* Rt = GI->GetSubsystem<UVidaLocaRealtimeSubsystem>())
		{
			Rt->SendZoneChat(Message.TrimStartAndEnd());
		}
	}
}

void UVidaLocaHudWidget::TriggerStreetAction(const FString& ActionId)
{
	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaApiSubsystem* Api = GI->GetSubsystem<UVidaLocaApiSubsystem>())
		{
			Api->ExecuteStreetAction(ActionId);
		}
	}
}

void UVidaLocaHudWidget::HandleProfileUpdated(const FVidaLocaPlayerProfile& Profile)
{
	BP_OnProfileUpdated(Profile);
}

void UVidaLocaHudWidget::HandleChatMessage(const FString& SenderName, const FString& Message, const FString& Channel)
{
	BP_OnChatMessageReceived(SenderName, Message, Channel);
}

void UVidaLocaHudWidget::HandleWorldEvent(const FVidaLocaWorldEvent& EventData)
{
	BP_OnWorldEventReceived(EventData);
}
