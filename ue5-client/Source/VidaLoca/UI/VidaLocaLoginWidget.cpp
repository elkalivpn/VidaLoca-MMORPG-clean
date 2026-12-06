#include "VidaLocaLoginWidget.h"
#include "Engine/GameInstance.h"
#include "Network/VidaLocaApiSubsystem.h"

void UVidaLocaLoginWidget::NativeConstruct()
{
	Super::NativeConstruct();

	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaApiSubsystem* Api = GI->GetSubsystem<UVidaLocaApiSubsystem>())
		{
			Api->OnAuthCompleted.AddUniqueDynamic(this, &UVidaLocaLoginWidget::HandleAuthCompleted);
		}
	}
}

void UVidaLocaLoginWidget::NativeDestruct()
{
	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaApiSubsystem* Api = GI->GetSubsystem<UVidaLocaApiSubsystem>())
		{
			Api->OnAuthCompleted.RemoveDynamic(this, &UVidaLocaLoginWidget::HandleAuthCompleted);
		}
	}

	Super::NativeDestruct();
}

void UVidaLocaLoginWidget::SubmitEmailLogin(const FString& Email, const FString& Password)
{
	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaApiSubsystem* Api = GI->GetSubsystem<UVidaLocaApiSubsystem>())
		{
			Api->LoginWithEmail(Email, Password);
		}
	}
}

void UVidaLocaLoginWidget::SubmitGuestLogin(const FString& DisplayName)
{
	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaApiSubsystem* Api = GI->GetSubsystem<UVidaLocaApiSubsystem>())
		{
			Api->LoginAsGuest(DisplayName);
		}
	}
}

void UVidaLocaLoginWidget::SubmitAdultRegister(const FString& Email, const FString& Username, const FString& DisplayName, const FString& Password)
{
	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaApiSubsystem* Api = GI->GetSubsystem<UVidaLocaApiSubsystem>())
		{
			Api->RegisterAdultAccount(Email, Username, DisplayName, Password);
		}
	}
}

void UVidaLocaLoginWidget::HandleAuthCompleted(bool bSuccess, const FString& ErrorMessage)
{
	BP_OnAuthResult(bSuccess, ErrorMessage);
}
